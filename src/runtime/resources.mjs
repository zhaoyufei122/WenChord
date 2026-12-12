// 所有程序资源都相对当前安装位置解析。学习数据的位置由 environment.mjs 单独决定。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP_ROOT = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
export const sourceFile = (...parts) => path.join(APP_ROOT, 'src', ...parts);
export const readPrompt = name => fs.readFileSync(sourceFile('ai', 'prompts', name + '.md'), 'utf8');

export function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { return null; }
}
