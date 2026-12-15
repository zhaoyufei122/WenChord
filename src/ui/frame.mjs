import { join, extname, basename } from 'node:path';
import { readFileSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs';
import { decorate } from './shell.mjs';
import { appDir, resource } from '../runtime/resources.mjs';
import { sketches, sketchSvg, normalizeSketch } from './illustrations.mjs';
import { examples } from '../core/seed.mjs';
const scripts = ['graph', 'reader', 'materials', 'academy'];
const browserFiles = ['purify.min.js', 'marked.min.js', 'katex/katex.min.js', 'katex/katex.min.css'];
const assets = new Map();
for (const item of browserFiles) assets.set(item, join(appDir, 'vendor', item));
for (const name of readdirSync(join(appDir, 'vendor/katex/fonts'))) {
  if (extname(name) === '.woff2') assets.set('katex/fonts/' + name, join(appDir, 'vendor/katex/fonts', name));
}
for (const item of scripts) assets.set(item + '.js', join(appDir, 'src/ui/components', item + '.js'));
assets.set('academy.css', join(appDir, 'src/ui/academy.css'));
export function asset(route) {
  const file = assets.get(route);
  if (!file) return null;
  return {
    body: readFileSync(file),
    type: {
      '.js': 'text/javascript',
      '.css': 'text/css',
      '.woff2': 'font/woff2'
    }[extname(file)]
  };
}
export function exampleBooks() {
  return examples.map((example, i) => {
    const at = new Date(Date.now() - example.age * 60000).toISOString();
    const cards = [{
      id: 'start',
      parent: null,
      at,
      question: example.q,
      blocks: example.blocks,
      mode: 'learn',
      rating: example.level
    }];
    for (const [mode, child] of [['teach', example.retell], ['aside', example.follow]]) {
      if (child) cards.push({
        id: mode,
        mode,
        at,
        question: child.q,
        parent: 'start',
        blocks: child.blocks,
        rating: 0
      });
    }
    return {
      schema: 1,
      id: example.slug,
      title: example.title,
      area: example.area,
      cards,
      sources: [],
      created: at,
      illustration: example.illustration || sketches.study,
      revision: 0
    };
  });
}
function subjectDrawing(book) {
  const subject = book.area + ' ' + book.title;
  const fallback = /强化学习|reward/i.test(subject) ? 'reward' : /机械|机器人|robot/i.test(subject) ? 'robotics' : /DOA|声源|声学|测向/i.test(subject) ? 'doa' : 'study';
  return sketchSvg(normalizeSketch(book.illustration) || sketches[fallback]);
}
export function cover(book) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(subjectDrawing(book));
}
export function page(ui, demo = false, base = '/assets/') {
  const samples = demo ? exampleBooks().map(book => ({
    ...book,
    cover: cover(book)
  })) : null;
  const tags = browserFiles.filter(f => f.endsWith('.js')).concat(scripts.map(s => s + '.js')).map(f => '<script defer src="' + base + f + '"></script>').join('\n');
  const boot = JSON.stringify({
    samples,
    blank: cover({})
  }).replace(/</g, '\\u003c');
  const frame = '<!doctype html><html lang="zh-Hans"><head><meta charset="utf-8">' + '<meta name="viewport" content="width=device-width,initial-scale=1"><title>问弦 · WenChord</title>' + '<!--theme--><link rel="stylesheet" href="' + base + 'katex/katex.min.css">' + '<link rel="stylesheet" href="' + base + 'academy.css">' + tags + '</head>' + '<body><!--nav--><main id="desk"></main><dialog id="sheet"></dialog>' + '<div id="toast" role="status" hidden></div><script id="bootstrap" type="application/json">' + boot + '</script>' + '<!--connections--></body></html>';
  return decorate(frame, 'home', demo ? {
    preview: true,
    label: '离线体验'
  } : ui);
}
export function buildPreview(target) {
  mkdirSync(target, {
    recursive: true
  });
  for (const [url, file] of assets) {
    const folder = join(target, 'assets', url.slice(0, url.length - basename(url).length));
    mkdirSync(folder, {
      recursive: true
    });
    copyFileSync(file, join(folder, basename(file)));
  }
  for (const notice of ['LICENSE', 'vendor/marked.LICENSE.md', 'vendor/dompurify.LICENSE', 'vendor/katex/LICENSE']) {
    copyFileSync(join(appDir, notice), join(target, notice.replaceAll('/', '-')));
  }
  return page(null, true, 'assets/');
}
