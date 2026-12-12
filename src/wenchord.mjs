#!/usr/bin/env node
// node . [项目] 打开学习空间。run 在前台运行，stop 关闭服务。
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { APP, dataDir, endpoint } from './runtime/environment.mjs';
import { APP_ROOT, readJson } from './runtime/resources.mjs';
import { openWindow } from './runtime/window.mjs';
import { SLUG } from './learning/library.mjs';

const { BASE, PORT } = endpoint();
const ROOT = dataDir();
const LOG_FILE = path.join(ROOT, 'server.log');
const SELF = fileURLToPath(import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// ---------- 命令 ----------
async function status() {
  try {
    const r = await fetch(BASE + '/__vl', { redirect:'error', signal: AbortSignal.timeout(800) });
    const j = await r.json();
    return j && j.app === APP ? j : 'other';
  } catch (e) {
    return e?.name === 'SyntaxError' ? 'other' : null;
  }
}

async function open(slug, code) {
  if (slug && (!SLUG.test(slug) || !fs.existsSync(path.join(ROOT, slug, 'topic.json')))) {
    console.error(`没有这个学习项目：${path.join(ROOT, slug)}`);
    process.exit(1);
  }
  let st = await status();
  if (st === 'other') {
    console.error(`端口 ${PORT} 被别的程序占用了。可以用环境变量 WENCHORD_PORT 换一个端口。`);
    process.exit(1);
  }
  if (st && (st.app !== APP || st.code !== code)) {
    await stop(true);
    st = null;
  }
  if (!st) {
    fs.mkdirSync(ROOT, { recursive: true });
    const log = fs.openSync(LOG_FILE, 'a');
    spawn(process.execPath, [SELF, 'run'], { detached: true, windowsHide:true, stdio: ['ignore', log, log] }).unref();
    for (let i = 0; i < 50 && !st; i++) {
      await sleep(100);
      st = await status();
    }
    if (!st || st === 'other') {
      console.error(`服务没能启动，看日志：${LOG_FILE}`);
      process.exit(1);
    }
  }
  const url = BASE + '/' + (slug ? slug + '/' : '');
  await openWindow(url);
  console.log(`问弦 WenChord：${url}`);
}

async function stop(quiet) {
  const st = await status();
  if (!st || st === 'other') {
    if (!quiet) console.log('服务没在运行。');
    return;
  }
  if (st.version) {
    const r = await fetch(BASE+'/api/exit', {method:'POST',headers:{Origin:BASE,'Content-Type':'application/json'},body:'{}',redirect:'error',signal:AbortSignal.timeout(3000)});
    if (!r.ok) {
      console.error('仍有问题在回答。请先等回答完成或在页面上停止它，再退出问弦。');
      process.exit(1);
    }
  } else {
    // 兼容没有退出接口的旧版服务。
    try { process.kill(st.pid); } catch { /* 已经退出 */ }
  }
  for (let i = 0; i < 30 && (await status()); i++) await sleep(100);
  if (!quiet) console.log('服务已关闭。');
}

// 配置错误时也要能退出，停止命令不初始化模型连接。
const command = process.argv[2] ?? '';
if (command === '--version') {
  console.log(readJson(path.join(APP_ROOT, 'package.json')).version);
} else if (command === 'stop') {
  await stop();
} else {
  const { serve, CODE } = await import('./runtime/server.mjs');
  if (command === 'run') serve();
  else await open(command, CODE);
}
