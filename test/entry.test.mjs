import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { APP_ROOT, readJson, readPrompt } from '../src/runtime/resources.mjs';
import { codeRev } from '../src/ui/pages.mjs';

const pkg = readJson(path.join(APP_ROOT, 'package.json'));

test('源码目录和命令行从任意工作目录启动时都识别同一版本', t => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), '问弦 入口 '));
  t.after(() => fs.rmSync(cwd, { recursive:true, force:true }));
  const env = { ...process.env, WENCHORD_HOME:path.join(cwd, 'records') };
  assert.equal(pkg.main, pkg.bin.wenchord);
  for (const entry of [APP_ROOT, path.join(APP_ROOT, pkg.bin.wenchord)]) {
    const output = path.join(cwd, 'version.txt');
    const fd = fs.openSync(output, 'w');
    try {
      execFileSync(process.execPath, [entry, '--version'], { cwd, env, stdio:['ignore', fd, 'inherit'] });
    } finally { fs.closeSync(fd); }
    assert.equal(fs.readFileSync(output, 'utf8').trim(), pkg.version);
    fs.unlinkSync(output);
  }
  assert.deepEqual(fs.readdirSync(cwd), []);
});

test('本机服务能加载首页、学习档案、离线示例和全部教学提示词', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '问弦 资源 '));
  const prev = process.env;
  process.env = { ...prev, WENCHORD_HOME:dir, WENCHORD_PORT:'4196' };
  t.after(() => { process.env = prev; fs.rmSync(dir, { recursive:true, force:true }); });
  const { handle } = await import('../src/runtime/server.mjs');
  async function get(url) {
    let status, result;
    const req = { url, method:'GET', headers:{ host:'127.0.0.1:4196' } };
    await handle(req, { writeHead(code) { status = code; }, end(body) { result = body; } });
    assert.equal(status, 200, url);
    return result;
  }
  const status = JSON.parse(await get('/__vl'));
  assert.equal(status.version, pkg.version);
  assert.equal(status.app, pkg.name);
  assert.ok(codeRev() > 0);
  for (const name of ['lesson', 'plan', 'materials', 'review', 'organize']) {
    assert.ok(readPrompt(name).trim(), name);
  }
  for (const [route, label] of [['/', '今天想弄懂什么'], ['/_demo/', '梯度下降'], ['/_me/', '学习档案']]) {
    const page = await get(route);
    assert.ok(page.includes(label), route);
    assert.match(page, /data:image\/svg\+xml;base64,/);
    assert.doesNotMatch(page, /__(TOPIC|HOME|ME|SPEC)_JSON__|<!--(theme|nav|connections)-->/);
  }
  assert.deepEqual(fs.readdirSync(dir), []);
});
