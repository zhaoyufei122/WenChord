#!/usr/bin/env node
import { join, resolve } from 'node:path';
import { fork } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { options } from './runtime/environment.mjs';
import { openWindow } from './runtime/window.mjs';
import { appDir } from './runtime/resources.mjs';
import { listen } from './runtime/service.mjs';
import { buildPreview } from './ui/frame.mjs';
import { importArchives, Library } from './core/notebooks.mjs';

// Windows 启动器等待前台命令返回。服务监听成功后交给独立进程继续运行。
function startBackgroundService() {
  return new Promise((resolve, reject) => {
    const service = fork(new URL(import.meta.url), ['serve'], {
      detached: true,
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'ignore', 'ipc']
    });
    const timer = setTimeout(() => {
      service.kill();
      fail(new Error('本机服务启动超时'));
    }, 15000);
    function fail(error) {
      clearTimeout(timer);
      reject(error);
    }
    const stopped = () => fail(new Error('本机服务未能启动'));
    service.once('error', fail);
    service.once('exit', stopped);
    service.once('message', message => {
      if (message !== 'listening') return;
      clearTimeout(timer);
      service.off('exit', stopped);
      service.disconnect();
      service.unref();
      resolve();
    });
  });
}

async function main() {
  const [command = 'open', path] = process.argv.slice(2);
  const config = options();
  if (command === 'demo') {
    const dest = path ? resolve(path) : join(appDir, 'local', 'demo');
    const index = join(dest, 'index.html');
    writeFileSync(index, buildPreview(dest));
    console.log(index);
    return;
  }
  if (command === 'import') {
    if (!path) throw new Error('用法  node . import <旧数据目录>');
    const report = importArchives(path, new Library(config.directory));
    console.log('导入项目', report.added, '问答', report.cards, '跳过', report.skipped, '失败', report.failed);
    if (report.failed) process.exitCode = 1;
    return;
  }
  const {
    origin
  } = config;
  if (!['stop', 'serve', 'open'].includes(command)) throw new Error('可用命令  open / serve / demo / import / stop');
  const health = await fetch(origin + '/health', {
    signal: AbortSignal.timeout(1200),
    redirect: 'error'
  }).then(r => r.json()).catch(() => null);
  if (health && (health.name !== 'wenchord' || health.protocol !== 2)) throw new Error('端口被占用，请设置 WENCHORD_PORT');
  if (command === 'stop') {
    if (!health) return;
    const result = await fetch(origin + '/api/exit', {
      method: 'POST',
      body: '{}',
      headers: {
        'Content-Type': 'application/json',
        Origin: origin
      }
    });
    if (!result.ok) throw new Error((await result.json()).message);
    return;
  }
  if (!health) {
    if (process.platform === 'win32' && command === 'open') await startBackgroundService();
    else await listen(config);
  }
  if (command === 'serve') process.send?.('listening');
  console.log('问弦 WenChord', origin);
  if (command === 'open' && process.env.WENCHORD_NO_OPEN !== '1') await openWindow(origin);
}
main().catch(error => {
  console.error(error.code === 'EADDRINUSE' ? '此端口正在使用，请设置 WENCHORD_PORT' : error.message);
  process.exitCode = 1;
});
