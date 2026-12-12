// 把项目和讲解规则注入学习页，页面资源每次从当前安装目录读取。
import fs from 'node:fs';
import path from 'node:path';
import { readJson, readPrompt, sourceFile } from '../runtime/resources.mjs';
import { decorate, DEFAULT_UI } from './shell.mjs';
import { normalizeSketch, sketchSvg, sketches, sketchPrompt } from './illustrations.mjs';

// 嵌进 <script> 里的 JSON：转义 <，避免内容里的 </script> 提前结束脚本
export const embed = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
export const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function answerSpec(files) {
  return readPrompt('lesson')
    .replace(/<!--files-->([\s\S]*?)<!--\/files-->/g, (_, rules) => files ? rules : '');
}

// 学习页：模板 + 这个项目的 topic.json + 回答格式
// topic：服务传进来的项目（「学习者是谁」换成了现在的「关于我」）；不传就读 topic.json
export function renderTopic(dir, topic = readJson(path.join(dir, 'topic.json')), ui = DEFAULT_UI) {
  if (!topic) return null;
  const spec = answerSpec(ui.files);
  const template = fs.readFileSync(sourceFile('ui', 'lesson.html'), 'utf8');
  return '<!DOCTYPE html>\n<html lang="zh-CN">\n' + decorate(template, 'topic', ui)
    .replace('/*sketch-validator*/', () => normalizeSketch.toString())
    .replace('__SKETCH_SPEC__', () => embed(sketchPrompt))
    .replace('__TITLE__', () => escapeHtml((topic.title ? topic.title + ' · ' : '') + '问弦 WenChord'))
    .replace('__TOPIC_JSON__', () => embed(topic))
    .replace('__SPEC_JSON__', () => embed(spec)) + '\n</html>\n';
}

export function renderHome(data, ui = DEFAULT_UI) {
  return decorate(fs.readFileSync(sourceFile('ui', 'library.html'), 'utf8'), 'home', ui)
    .replace('/*sketch-renderer*/', () => [normalizeSketch.toString(),sketchSvg.toString()].join('\n'))
    .replace('__SKETCHES__', () => embed(sketches))
    .replace('__HOME_JSON__', () => embed(data));
}
export function renderMe(data, ui = DEFAULT_UI) {
  return decorate(fs.readFileSync(sourceFile('ui', 'profile.html'), 'utf8'), 'me', ui)
    .replace('__ME_JSON__', () => embed(data));
}

// 页面代码最后改动的时间：模板或回答格式改了，开着的页面就刷新
export function codeRev() {
  const m = (f) => { try { return fs.statSync(sourceFile('ui', f)).mtimeMs; } catch { return 0; } };
  return Math.max(m('lesson.html'), m('../ai/prompts/lesson.md'), m('library.html'), m('profile.html'), m('theme.css'), m('model-picker.html'), m('settings.html'));
}
