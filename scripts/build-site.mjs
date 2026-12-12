// 只收录问弦的宣传片、预设示例与配套依赖，不访问学习数据。
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildPreview } from '../src/learning/examples.mjs';
import { APP_ROOT, sourceFile } from '../src/runtime/resources.mjs';

const site = path.join(APP_ROOT, 'local', 'site');
const media = path.join(APP_ROOT, 'docs', 'media');
fs.mkdirSync(site, {recursive:true});
const page = fs.readFileSync(path.join(media, 'index.html'), 'utf8')
  .replaceAll('../../local/preview/', 'demo/')
  .replaceAll('../../src/assets/mark.svg', 'mark.svg');
fs.writeFileSync(path.join(site, 'index.html'), page);
fs.writeFileSync(path.join(site, '.nojekyll'), '');
for (const file of ['poster.png', 'wenchord.mp4']) {
  fs.copyFileSync(path.join(media, file), path.join(site, file));
}
fs.copyFileSync(path.join(APP_ROOT, 'LICENSE'), path.join(site, 'LICENSE'));
fs.copyFileSync(sourceFile('assets', 'mark.svg'), path.join(site, 'mark.svg'));
buildPreview(path.join(site, 'demo'));
console.log(pathToFileURL(path.join(site,'index.html')).href);
