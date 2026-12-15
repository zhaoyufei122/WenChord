// 网页与桌面图标使用同一份图形，浏览器只接收模型的公开名称和能力。
import fs from 'node:fs';
import { NAME } from '../runtime/environment.mjs';

export const DEFAULT_UI = { label:'Claude Code', files:true };
const icon = fs.readFileSync(new URL('../assets/mark.svg',import.meta.url),'utf8').replace('0 0 128 128','12 12 104 104');
const favicon = '<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,' + Buffer.from(icon).toString('base64') + '">';
const mark = icon.replace('<svg ', '<svg class="wc-mark" aria-hidden="true" ');
const brand = '<a class="wc-brand" href="#/" aria-label="' + NAME + ' 首页">' + mark + '<span>问弦 <b>WenChord</b></span></a>';
function nav(active) {
  const link = (id, href, text) => '<a href="' + href + '"' + (active === id ? ' aria-current="page"' : '') + '>' + text + '</a>';
  return '<header class="wc-nav"><div>' + brand + '<nav aria-label="主导航">' +
    link('home', '#/', '学习空间') + link('me', '#/profile', '学习档案') + '</nav><div class="wc-nav-tools"><!--model--><!--layout-button--></div></div></header>';
}

export function decorate(template, page, ui = DEFAULT_UI) {
  const css = fs.readFileSync(new URL('theme.css', import.meta.url), 'utf8');
  const label = String(ui.label).replace(/[&<>"]/g, c=>({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'}[c]));
  const mode = ui.preview ? 'preview' : ui.files ? 'files' : 'chat';
  const layout=fs.readFileSync(new URL('settings.html',import.meta.url),'utf8');
  const picker=ui.preview?'':fs.readFileSync(new URL('model-picker.html',import.meta.url),'utf8');
  return template.replace('<!--connections-->',()=>layout+picker).replace('<!--nav-->', () => nav(page))
    .replace('<!--brand-->', () => brand)
    .replace('<!--layout-button-->', () => '<button type="button" id="wc-settings" title="设置" aria-label="设置" aria-haspopup="dialog" aria-controls="wc-layout" aria-expanded="false"><svg class="wc-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5H4m16 0h-5m0 7H4m16 0h-1M5 19H4m16 0h-9"/><circle cx="12" cy="5" r="2.5"/><circle cx="17" cy="12" r="2.5"/><circle cx="8" cy="19" r="2.5"/></svg></button>')
    .replace('<!--model-->', () => ui.preview ? '<span class="wc-model" data-mode="preview">' + label + '</span>' :
      '<button type="button" class="wc-model" aria-haspopup="dialog" aria-expanded="false" aria-controls="wc-ai" data-mode="' + mode +
      '" data-connection="'+(ui.id||'')+'" data-ready="'+(ui.ready!==false)+'" title="选择 AI · '+label+'">'+(ui.ready===false?'连接 AI':label)+'</button>')
    .replace('<!--theme-->', () => favicon + '<style>' + css + '</style>');
}
