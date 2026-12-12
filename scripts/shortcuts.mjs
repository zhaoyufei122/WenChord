#!/usr/bin/env node
// 装好以后做的事：scripts/install.sh 最后运行它。图标坏了、程序挪了地方，也可以单独运行：node scripts/shortcuts.mjs
//   1. 读取本机配置
//   2. 做「问弦 WenChord」图标：Mac 上放进「应用程序」（scripts/launchers/macos.mjs），Linux 上放进应用菜单（scripts/launchers/linux.mjs）
//   3. 桌面上放一个指向它的快捷方式
//   4. 打开它：服务在后台开起来，浏览器打开首页
//   5. 打印几句用法
// 测试用的环境变量：WENCHORD_APP_DIR（图标放哪；Linux 上是 .desktop 放哪）、WENCHORD_DESKTOP（快捷方式放哪）、
// WENCHORD_LAUNCHER_DIR（Linux 上启动脚本和图标放哪）、WENCHORD_NO_OPEN（不打开）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
import { NAME, ID, servicePort, dataDir } from '../src/runtime/environment.mjs';
const PORT = servicePort();
const MAC = process.platform === 'darwin';
const LINUX = process.platform === 'linux';
const DATA = dataDir();
const XDG_DATA = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
const APP_DIR = process.env.WENCHORD_APP_DIR || process.env.VIBE_LEARNING_APP_DIR
  || (MAC ? (writable('/Applications') ? '/Applications' : path.join(os.homedir(), 'Applications')) : path.join(XDG_DATA, 'applications'));
const DESKTOP = process.env.WENCHORD_DESKTOP || process.env.VIBE_LEARNING_DESKTOP || desktopDir();
const APP = MAC ? path.join(APP_DIR, NAME + '.app') : path.join(APP_DIR, 'wenchord.desktop');
const LAUNCHER = path.join(process.env.WENCHORD_LAUNCHER_DIR || process.env.VIBE_LEARNING_LAUNCHER_DIR || path.join(XDG_DATA, 'wenchord'), 'launcher.sh');
const MENU = MAC ? '「应用程序」' : '应用菜单';
const notes = [];

if (!MAC && !LINUX) {
  console.error('问弦 WenChord 目前只支持 Mac 和 Linux。');
  process.exit(1);
}

// 没有命令行客户端也可以用兼容接口。密钥不会写进启动项。
// 2. 图标
fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(APP_DIR, { recursive: true });
const maker = MAC ? path.join(HERE, 'launchers', 'macos.mjs') : path.join(HERE, 'launchers', 'linux.mjs');
execFileSync(process.execPath, [maker, APP_DIR], { stdio: 'inherit' });

// 3. 桌面快捷方式；那里已经有别的同名东西就不动
//    Mac：一个指向图标的链接。Linux：把启动项复制一份到桌面，标成「允许启动」（GNOME 桌面要这样才点得开）
try {
  if (MAC) {
    const link = path.join(DESKTOP, NAME);
    let st = null;
    try { st = fs.lstatSync(link); } catch { /* 没有 */ }
    if (!st || (st.isSymbolicLink() && path.resolve(DESKTOP,fs.readlinkSync(link)) === APP)) {
      if (!st) fs.symlinkSync(APP, link);
      console.log(`桌面上放了快捷方式：${link}`);
    } else console.log(`桌面上已经有一个「${NAME}」，没有动它。`);
  } else {
    const file = path.join(DESKTOP, 'wenchord.desktop');
    let ours = true;
    try { ours = fs.readFileSync(file, 'utf8').includes(`X-WenChord-Id=${ID}`); } catch { /* 没有 */ }
    if (ours) {
      fs.mkdirSync(DESKTOP, { recursive: true });
      fs.copyFileSync(APP, file);
      fs.chmodSync(file, 0o755);
      try { execFileSync('gio', ['set', file, 'metadata::trusted', 'true'], { stdio: 'ignore' }); } catch { /* 没有 gio 或者不是 GNOME，不管它 */ }
      console.log(`桌面上放了快捷方式：${file}`);
    } else console.log(`桌面上已经有一个别的 wenchord.desktop，没有动它。`);
  }
} catch {
  notes.push(`桌面上的快捷方式没放上（没有权限）。可以在${MENU}里找到 ${NAME}${MAC ? '，把它拖到桌面或程序坞' : ''}。`);
}

// 4. 打开：图标会把服务开起来（代码更新过就重启），再打开浏览器
let up = false;
if (!process.env.WENCHORD_NO_OPEN && !process.env.VIBE_LEARNING_NO_OPEN) {
  try {
    if (MAC) execFileSync('/usr/bin/open', [APP]);
    // Linux：直接运行启动脚本（和点图标一样），让它自己在后台跑，不等它
    else spawn(LAUNCHER, [], { detached: true, stdio: 'ignore' }).unref();
    for (let i = 0; i < 60 && !up; i++) {
      await new Promise((r) => setTimeout(r, 250));
      try { up = (await (await fetch(`http://127.0.0.1:${PORT}/__vl`, { signal: AbortSignal.timeout(500) })).json()).app === 'wenchord'; } catch { /* 还没起来 */ }
    }
  } catch { /* 下面说 */ }
  if (!up) notes.push(`首页没能自动打开。点一下「${NAME}」图标试试；还不行，看日志 ${path.join(DATA, 'server.log')}。`);
}

// 5. 用法
const where = MAC ? '（「应用程序」里也有，可以拖到程序坞）' : '（应用菜单里搜「问弦 WenChord」也有，可以右键「添加到收藏夹」放进程序坞）';
console.log(`
✓ 问弦 WenChord 装好了。${up ? '浏览器里已经打开了首页。' : ''}

以后怎么打开
  · 点桌面上的「${NAME}」${where}
  · 或者在 Claude Code 里打 /wenchord

怎么用
  1. 点右上角选择 AI，写下问题或自己的理解。点「下一步」逐行看推导，点「地图」回到之前的问题和追问。
  2. 哪一段没看懂，用鼠标选中它，点「追问这段」，问答会挂在旁边。
  3. 点「复述」，用自己的话讲一遍。收到反馈后，可以点「换个条件考我」练习应用。

要知道的
  · 可选已登录的 Claude Code、Codex 或自己的 API。测试连接和提问会消耗对应服务的额度。
  · 出题时可以继续追问。点问题旁的 × 只停止该条回答。
  · 学习记录保存在这台电脑上（${DATA.replace(os.homedir(), '~')}），提问内容和相关上下文会发给当前模型。
  · Claude Code 模式下可以在「资料」里加文件夹。
  · 更新时在新版源代码目录运行 bash scripts/install.sh。
${notes.length ? '\n还要注意\n' + notes.map((n) => '  · ' + n).join('\n') + '\n' : ''}`);

function writable(dir) {
  try { fs.accessSync(dir, fs.constants.W_OK); return true; } catch { return false; }
}
// 桌面文件夹：Linux 上按 xdg-user-dir 取（中文系统可能叫「桌面」），取不到就用 ~/Desktop
function desktopDir() {
  if (LINUX) {
    try {
      const d = execFileSync('xdg-user-dir', ['DESKTOP'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      if (d && d !== os.homedir()) return d;
    } catch { /* 没有这个命令 */ }
  }
  return path.join(os.homedir(), 'Desktop');
}
