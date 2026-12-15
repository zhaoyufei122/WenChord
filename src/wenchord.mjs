#!/usr/bin/env node
import { join, resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import { options } from './runtime/environment.mjs';
import { openWindow } from './runtime/window.mjs';
import { appDir } from './runtime/resources.mjs';
import { listen } from './runtime/service.mjs';
import { buildPreview } from './ui/frame.mjs';
import { importArchives, Library } from './core/notebooks.mjs';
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
  if (!health) await listen(config);
  console.log('问弦 WenChord', origin);
  if (command === 'open' && process.env.WENCHORD_NO_OPEN !== '1') await openWindow(origin);
}
main().catch(error => {
  console.error(error.code === 'EADDRINUSE' ? '此端口正在使用，请设置 WENCHORD_PORT' : error.message);
  process.exitCode = 1;
});
