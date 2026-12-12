#!/usr/bin/env node
// 在 Linux 上做「问弦 WenChord」启动项（mac/make-app.mjs 的 Linux 版）：在应用菜单里点它，
// 和在终端里运行 node serve.mjs 一样，服务没开就在后台开起来，再在浏览器里打开首页。它自己没有窗口。
// 用法：node linux/make-launcher.mjs [放 .desktop 的文件夹]（默认 ~/.local/share/applications）
// 做出来的东西：
//   <应用菜单文件夹>/wenchord.desktop   应用菜单里的「问弦 WenChord」
//   <数据文件夹>/launcher.sh、icon.svg       启动脚本和图标（数据文件夹默认 ~/.local/share/wenchord，
//                                            环境变量 WENCHORD_LAUNCHER_DIR 可以换）
// 启动脚本里记着 node 和这个项目的位置，还有现在终端里的 PATH（从应用菜单打开的程序拿不到终端的 PATH，
// 就找不到 claude）。项目搬了家、命令行工具装到了别处，重新运行一次。
// 上网要走代理的：每次打开时先从登录 shell 里取代理设置；取不到、而系统设置里开了手动代理（GNOME），
// 就用系统设置里的地址。都交给 claude。
// 图标用 mac/icon.svg。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.dirname(HERE);
import { NAME, ID, ENV } from '../identity.mjs';
const FILE = 'wenchord.desktop';

if (process.platform !== 'linux') {
  console.error('只能在 Linux 上用（Mac 用 mac/make-app.mjs）。');
  process.exit(1);
}

const xdgData = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
const dest = process.argv[2] ? path.resolve(process.argv[2]) : path.join(xdgData, 'applications');
const libDir = process.env.WENCHORD_LAUNCHER_DIR || process.env.VIBE_LEARNING_LAUNCHER_DIR || path.join(xdgData, 'wenchord');
const entry = path.join(dest, FILE);
const launcherPath = path.join(libDir, 'launcher.sh');
const iconPath = path.join(libDir, 'icon.svg');

// 同名的别的启动项不动
if (fs.existsSync(entry) && !isOurs(entry)) {
  console.error(`${entry} 已经是别的程序的启动项了，没有动它。`);
  process.exit(1);
}

const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
const exports = [['PATH', process.env.PATH], ...ENV.map((k) => [k, process.env[k]])].filter(([, v]) => v).map(([k, v]) => `export ${k}=${q(v)}`);
const launcher = `#!/bin/bash
# 由 ${q(path.join(REPO, 'linux', 'make-launcher.mjs'))} 生成。服务没开就在后台开起来，再在浏览器里打开首页。
${exports.join('\n')}
# 代理：先从登录 shell 里取（最多等 5 秒），只认这几个变量
while IFS= read -r line; do
  case "$line" in
    http_proxy=*|https_proxy=*|all_proxy=*|no_proxy=*|HTTP_PROXY=*|HTTPS_PROXY=*|ALL_PROXY=*|NO_PROXY=*) export "$line" ;;
  esac
done < <(timeout 5 "\${SHELL:-/bin/bash}" -lic 'echo __WENCHORD_ENV__; env' 2>/dev/null </dev/null | sed -n '/^__WENCHORD_ENV__$/,$p')
# 取不到，而系统设置里开了手动代理（GNOME），就用系统设置里的
if [ -z "\${http_proxy:-}\${https_proxy:-}\${HTTP_PROXY:-}\${HTTPS_PROXY:-}\${all_proxy:-}\${ALL_PROXY:-}" ] && command -v gsettings >/dev/null 2>&1 \\
   && [ "$(gsettings get org.gnome.system.proxy mode 2>/dev/null)" = "'manual'" ]; then
  gs() { gsettings get "org.gnome.system.proxy.$1" "$2" 2>/dev/null | tr -d "'"; }
  h=$(gs https host); p=$(gs https port)
  if [ -z "$h" ] || [ "$p" = "0" ]; then h=$(gs http host); p=$(gs http port); fi
  if [ -n "$h" ] && [ -n "$p" ] && [ "$p" != "0" ]; then
    export http_proxy="http://$h:$p" https_proxy="http://$h:$p" HTTP_PROXY="http://$h:$p" HTTPS_PROXY="http://$h:$p"
  fi
  sh=$(gs socks host); sp=$(gs socks port)
  if [ -n "$sh" ] && [ -n "$sp" ] && [ "$sp" != "0" ]; then
    export all_proxy="socks5h://$sh:$sp" ALL_PROXY="socks5h://$sh:$sp"
  fi
  np="localhost,127.0.0.1,::1"
  for x in $(gsettings get org.gnome.system.proxy ignore-hosts 2>/dev/null | tr -d "[]' " | tr ',' ' '); do
    case ",$np," in *",$x,"*) ;; *) np="$np,$x" ;; esac
  done
  export no_proxy="$np" NO_PROXY="$np"
fi
out=$(${q(process.execPath)} ${q(path.join(REPO, 'serve.mjs'))} 2>&1) && exit 0
if command -v zenity >/dev/null 2>&1; then
  zenity --error --title=${q(NAME + ' 没能打开')} --text="$out" 2>/dev/null
elif command -v notify-send >/dev/null 2>&1; then
  notify-send ${q(NAME + ' 没能打开')} "$out"
fi
echo "$out" >&2
exit 1
`;

const desktop = `[Desktop Entry]
Type=Application
Name=${NAME}
Comment=讲出你的理解，动手验证，再换个例子试试
Exec=${execQuote(launcherPath)}
Icon=${iconPath}
Terminal=false
Categories=Education;
StartupNotify=false
StartupWMClass=wenchord
Keywords=WenChord;学习;问弦;
X-WenChord-Id=${ID}
`;

fs.mkdirSync(libDir, { recursive: true });
fs.mkdirSync(dest, { recursive: true });
fs.writeFileSync(launcherPath, launcher, { mode: 0o755 });
fs.chmodSync(launcherPath, 0o755);
fs.copyFileSync(path.join(REPO, 'mac', 'icon.svg'), iconPath);
fs.writeFileSync(entry, desktop, { mode: 0o755 });
fs.chmodSync(entry, 0o755);
console.log(`做好了：${entry}\n应用菜单里搜「${NAME}」就能找到，可以右键「添加到收藏夹」放进程序坞。`);

// .desktop 里 Exec 的引号规则：路径里有空格、引号等就整个包起来
function execQuote(p) {
  return /[\s"'\\$`]/.test(p) ? `"${p.replace(/(["\\$`])/g, '\\$1')}"` : p;
}
function isOurs(f) {
  try { return fs.readFileSync(f, 'utf8').includes(`X-WenChord-Id=${ID}`); } catch { return false; }
}
