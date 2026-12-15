#!/usr/bin/env node
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildPreview, page } from '../src/ui/frame.mjs';
import { appDir } from '../src/runtime/resources.mjs';
import { Library, importArchives, parents } from '../src/core/notebooks.mjs';
import '../src/ui/components/graph.js';
const tmp = mkdtempSync(join(tmpdir(), 'wc-check-'));
try {
  const preview = buildPreview(tmp);
  assert.ok(preview.includes('id="bootstrap"'));
  assert.ok(!preview.includes('type="password"'));
  const library = new Library(tmp);
  if (process.argv[2]) {
    const report = importArchives(process.argv[2], library);
    console.log('仅在临时目录读取项目', report);
    assert.equal(report.failed, 0);
    assert.equal(importArchives(process.argv[2], library).skipped, report.added);
    let branches = 0,
      diagrams = 0;
    for (const row of library.list()) {
      const book = library.get(row.id);
      for (const card of book.cards) {
        const route = parents(book, card.id);
        if (card.parent) {
          assert.ok(route.length > 1);
          assert.equal(route[0].parent, null);
          branches++;
        }
        for (const block of card.blocks) {
          if (block?.svg) diagrams++;
          if (block?.kind === 'plot') for (const curve of block.curves || []) globalThis.WenGraph.compile(curve.f);
        }
      }
    }
    console.log('追问和图解', {
      branches,
      diagrams
    });
  }
  const html = page({
    id: 'demo',
    ready: true,
    label: '本地检查'
  });
  for (const route of ['wc-settings', 'wc-ai', 'bootstrap']) assert.ok(html.includes('id="' + route + '"'));
  for (const file of readdirSync(join(appDir, 'src/ui/components'))) {
    assert.ok(html.includes('/assets/' + file));
  }
  console.log('已通过本机页面、离线资源和数据结构检查。');
} finally {
  rmSync(tmp, {
    recursive: true,
    force: true
  });
}
