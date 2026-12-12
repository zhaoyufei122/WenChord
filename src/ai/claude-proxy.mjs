// 从应用图标启动时，进程可能没有终端里的代理。只给当次 Claude 子进程补齐。
import { execFile } from 'node:child_process';
import { isIP } from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';

const runFile = promisify(execFile);
const options = { timeout: 1500, maxBuffer: 16384, windowsHide: true };

async function readGnome(key) {
  const i = key.lastIndexOf('.');
  const schema = 'org.gnome.system.proxy' + (i < 0 ? '' : '.' + key.slice(0, i));
  const { stdout } = await runFile('/usr/bin/gsettings', ['get', schema, key.slice(i + 1)], options);
  return stdout.trim();
}

const internetSettings = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings';
export async function readWindowsProxy(key, root = process.env.SystemRoot, run = runFile) {
  if (!root || !path.win32.isAbsolute(root)) return '';
  const { stdout } = await run(path.win32.join(root, 'System32', 'reg.exe'),
    ['query', internetSettings, '/v', key], options);
  // 只读取指定的值，不依赖 Windows 的界面语言。
  for (const line of stdout.split(/\r?\n/)) {
    const match = /^\s*(\w+)\s+REG_(?:DWORD|SZ)\s+(.+?)\s*$/.exec(line);
    if (match?.[1] === key) return match[2];
  }
  return '';
}

// 只接受主机和端口，不传递系统配置中的账号、密码或脚本。
function address(host, port, scheme = 'http') {
  if (!host || !/^\d{1,5}$/.test(port) || +port < 1 || +port > 65535) return;
  if (isIP(host) === 6) host = '[' + host + ']';
  else if (!/^[a-z0-9][a-z0-9.-]*$/i.test(host)) return;
  return scheme + '://' + host + ':' + port;
}

async function gnomeSettings(read) {
  if (await read('mode') !== "'manual'") return;
  const [secure, securePort, plain, plainPort, ignored] = await Promise.all(
    ['https.host', 'https.port', 'http.host', 'http.port', 'ignore-hosts'].map(key => read(key)));
  const hostname = value => /^'([^']+)'$/.exec(value)?.[1]?.trim();
  const http = address(hostname(plain), plainPort);
  const https = address(hostname(secure), securePort) || http;
  return { http, https, bypass: Array.from(ignored.matchAll(/'([^']+)'/g), m => m[1]) };
}

function windowsAddress(value) {
  const m = /^(?:(https?):\/\/)?(?:\[([0-9a-f:]+)\]|([a-z0-9.-]+))(?::(\d+))?\/?$/i.exec(value || '');
  if (!m) return;
  const scheme = m[1]?.toLowerCase() || 'http';
  return address(m[2] || m[3], m[4] || (scheme === 'https' ? '443' : '80'), scheme);
}

async function windowsSettings(read) {
  if (Number(await read('ProxyEnable')) !== 1) return;
  const server = await read('ProxyServer');
  const endpoints = new Map();
  for (const entry of server.trim().split(/[;\s]+/)) {
    const pair = /^(?:(http|https)=)?([^=]+)$/i.exec(entry);
    if (pair) endpoints.set(pair[1]?.toLowerCase() || 'default', pair[2]);
  }
  const proxy = scheme => windowsAddress(endpoints.get(scheme) ?? endpoints.get('default'));
  // Windows 可以只为 HTTP 配置代理，不能把它默认用于 Claude 的 HTTPS 请求。
  const https = proxy('https');
  if (!https) return;
  let ignored = '';
  try { ignored = await read('ProxyOverride') || ''; }
  catch (e) { if (e.code !== 1) throw e; } // 没有例外列表时这个注册表值可以不存在。
  return { http: proxy('http'), https, bypass: ignored.split(/[;\s]+/) };
}

export async function configureClaudeProxy(env, platform = process.platform, read) {
  const win = platform === 'win32';
  const keys = Object.keys(env);
  if (keys.some(k => env[k] && (win ? /^https?_proxy$/i : /^(?:https?_proxy|HTTPS?_PROXY)$/).test(k))) {
    return 'environment';
  }
  try {
    const config = win ? await windowsSettings(read || readWindowsProxy)
      : platform === 'linux' ? await gnomeSettings(read || readGnome) : undefined;
    if (!config?.https) return 'none';
    const bypass = new Set(['localhost', '127.0.0.1', '::1']);
    for (const k of keys) {
      if (k.toLowerCase() !== 'no_proxy') continue;
      for (const h of env[k].split(/[,\s]+/)) if (h) bypass.add(h);
    }
    for (const h of config.bypass) if (/^[*a-z0-9.:/_-]+$/i.test(h)) bypass.add(h);
    // Windows 环境变量名不区分大小写，避免把一对大小写同名变量交给 CreateProcess。
    function put(name, value) {
      if (win) env[keys.find(k => k.toUpperCase() === name) || name] = value;
      else env[name.toLowerCase()] = env[name] = value;
    }
    put('HTTPS_PROXY', config.https);
    if (config.http) put('HTTP_PROXY', config.http);
    put('NO_PROXY', [...bypass].join(','));
    return 'system';
  } catch { return 'none'; } // 未安装对应组件或无法读取时，沿用客户端原来的连接方式。
}
