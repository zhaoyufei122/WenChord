import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { page, buildPreview, cover } from '../src/ui/frame.mjs';
import { sketches, sketchSvg, normalizeSketch } from '../src/ui/illustrations.mjs';
import { options } from '../src/runtime/environment.mjs';
import '../src/ui/components/graph.js';
test('算式遵循幂、正负号、括号和函数优先级', () => {
  const {
    compile
  } = globalThis.WenGraph;
  assert.equal(compile('2^3^2')({}), 512);
  assert.equal(compile('-2^2')({}), -4);
  assert.equal(compile('min(1.2,exp(-2*(x+1)^2))')({
    x: -1
  }), 1);
  assert.equal(compile('sigmoid(0)*(1-sigmoid(0))')({}), .25);
  assert.equal(compile('w-2*eta*(w-2)')({
    w: 0,
    eta: .3
  }), 1.2);
});
test('曲线不接受程序语句、对象属性、未知函数', () => {
  for (const expr of ['x.y', 'fn(x)', 'this.x', 'log(x);', '{}', 'x +', 'sin(1,2)', 'max(3)', 'x=1', 'a[0]']) assert.throws(() => globalThis.WenGraph.compile(expr));
});
test('插图仅使用已验证的几何数据，插图失效时按主题回退', () => {
  for (const sketch of Object.values(sketches)) assert.match(sketchSvg(sketch), /<svg/);
  assert.equal(normalizeSketch({
    lines: [['ink', '<path/>'], ['gold', 20, 20, 4]]
  }), null);
  assert.equal(decodeURIComponent(cover({
    area: '机械臂'
  })).split(',').slice(1).join(','), sketchSvg(sketches.robotics));
});
test('直接打开离线文件即可加载公式、分步控制、资料选择和所有示例', t => {
  const dir = mkdtempSync(join(tmpdir(), 'wc-preview-'));
  t.after(() => rmSync(dir, {
    recursive: true
  }));
  const doc = buildPreview(dir);
  for (const [, asset] of doc.matchAll(/(?:src|href)="(assets\/[^"]+)"/g)) assert.equal(existsSync(join(dir, asset)), true);
  for (const id of ['gradient', 'attention', 'vectors', 'sound']) assert.ok(doc.includes('"id":"' + id + '"'));
  assert.doesNotMatch(doc, /id="wc-ai"/);
  assert.ok(existsSync(join(dir, 'vendor-katex-LICENSE')));
  assert.match(page({
    label: '<b>my model</b>',
    id: 'test',
    ready: true
  }), /&lt;b&gt;my model/);
});
test('只在独立地址启动并支持指定数据目录，拒绝端口覆盖错误', () => {
  assert.equal(options({}).origin, 'http://127.0.0.1:4196');
  assert.throws(() => options({
    WENCHORD_PORT: 'unknown'
  }));
  assert.throws(() => options({
    WENCHORD_PORT: '70000'
  }));
});
