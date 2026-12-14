#!/usr/bin/env node
// 检查一个学习项目：先查 topic.json 和问答的格式，再用无头 Chrome 打开学习页，宽屏、中等窗口、大屏、手机各一次。
// 用法：node scripts/check-project.mjs <项目目录>      比如 node scripts/check-project.mjs ~/.wenchord/<项目>
// 页面里放进现有的问答，再加一条把 11 种图都用上的样例问答（回答和问题里各带一处标记、两条备注），再试一遍：点备注、选中后标记和加备注、
// 展开成整页、左边的目录、打开地图跳回来；点标记再取消、在问题里标记、从地图里的标记节点跳到那处标记；
// 回答下面的快捷追问、引用和复述，以及复述页、复述合集、新开一页复述再返回。
// 删除备注：卡片上和备注页顶上的「删除」，点两下才删，连同下面挂着的备注一起删。
// 懂没懂：回答下面的「懂了 / 半懂 / 没懂」，点了亮、再点取消，字不混进回答。
// 跟着窗口大小变：没有备注的页问答在窗口正中，大窗口里问答区等比放大，目录不超出窗口。
// 公式：正文里的 $…$ 画出来了没有，金额、代码里的 $ 有没有被误当公式，符号表里长的符号压没压到字。
// 整页会不会被滚动、文字有没有撑出框、图有没有比回答区还宽、每种图有没有画出来、脚本有没有报错。有问题时退出码是 1。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { APP_ROOT } from '../src/runtime/resources.mjs';
import { renderTopic, renderHome } from '../src/ui/pages.mjs';
import { checkTopic } from '../src/learning/library.mjs';

const dir = path.resolve(process.argv[2] ?? '.');
const lint = checkTopic(dir);
for (const w of lint.warnings) console.warn('提醒：' + w);
if (lint.errors.length) {
  console.error('格式有问题：\n' + lint.errors.map((e) => '- ' + e).join('\n'));
  process.exit(1);
}
// 页面从本机服务的 /_vendor/ 取开源库；这里用 file:// 打开，换成 vendor/ 的文件地址
const pageHtml = renderTopic(dir).replaceAll('"/_vendor/', '"' + pathToFileURL(path.join(APP_ROOT, 'vendor')).href + '/');
const chrome = process.env.CHROME || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].find((p) => fs.existsSync(p));
if (!chrome) {
  console.error('找不到 Chrome。装好 Chrome，或者用环境变量 CHROME 指定路径。');
  process.exit(1);
}

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const col = (name) => { try { return fs.readdirSync(path.join(dir, 'data', name)).filter((n) => n.endsWith('.json')).map((n) => readJson(path.join(dir, 'data', name, n))).filter(Boolean); } catch { return []; } };
const fixture = {
  id: 'zz-check', at: '9999-01-01T00:00:00Z', q: '（排版检查用的样例：11 种图）', images: ['media/up-zzcheck1.png'],
  marks: [{ start: 0, end: 5, text: '一句话回答' }],
  qmarks: [{ start: 1, end: 5, text: '排版检查' }],
  blocks: [
    { t: 'text', md: '一句话回答，带 **加粗** 和 `代码`。' },
    // 自己画的图：带箭头 marker（id 会被改名）、一段混进来的脚本和外部图片（要被去掉）
    { t: 'view', kind: 'draw', title: '自己画的图', alt: '两个框，一个箭头', svg: '<svg viewBox="0 0 720 200" width="720" height="200"><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0L10 5L0 10z" style="fill:var(--accent)"/></marker></defs><rect x="20" y="60" width="200" height="80" rx="10" style="fill:var(--accent-soft);stroke:var(--accent)"/><text x="120" y="106" text-anchor="middle" font-size="16">你的电脑</text><line x1="220" y1="100" x2="480" y2="100" style="stroke:var(--accent);stroke-width:2" marker-end="url(#arrow)"/><rect x="480" y="60" width="220" height="80" rx="10" style="fill:var(--sheet);stroke:var(--ink-3)"/><text x="590" y="106" text-anchor="middle" font-size="16">claude.ai</text><script>window.__BAD = 1</script><image href="http://example.com/x.png" x="0" y="0" width="10" height="10"/><rect onclick="window.__BAD = 2" x="0" y="0" width="5" height="5"/></svg>' },
    { t: 'view', kind: 'tree', title: '组成', root: { name: '一个很长很长的根节点名字用来测试换行', note: '一句很长的说明文字，看看会不会把框撑破，再长一点再长一点', children: [{ name: '子一', note: '说明', mark: true }, { name: '子二', children: [{ name: '孙一' }, { name: '孙二' }] }] } },
    { t: 'view', kind: 'web', center: { name: '中心概念', note: '说明' }, links: ['contains', 'partOf', 'isa', 'needs', 'causes', 'contrast', 'extends', 'example'].map((rel, i) => ({ name: '相关概念 ' + (i + 1), rel, note: '一句说明' })) },
    { t: 'view', kind: 'flow', title: '时序图', actors: [{ id: 'a', name: '浏览器' }, { id: 'b', name: '家里的路由器' }, { id: 'c', name: '网站的服务器' }, { id: 'd', name: 'claude.ai' }], steps: [{ title: '交给路由器', body: '目的地不在家里的网络里，浏览器把请求交给路由器', from: 'a', to: 'b' }, { title: '查路由表', body: '按路由表决定下一站交给谁', at: 'b' }, { title: '加密发出', body: '一句比较长的说明文字，用来测试换行会不会把格子撑破，再长一点', from: 'b', to: 'c' }, { title: '再转一站', from: 'c', to: 'd' }, { title: '原路送回', body: '说明', from: 'd', to: 'a' }] },
    { t: 'view', kind: 'flow', steps: [{ title: '没有角色的第一步', body: '说明' }, { title: '第二步', body: '说明' }] },
    { t: 'view', kind: 'compare', items: [{ name: '方案一' }, { name: '方案二' }, { name: '方案三' }], rows: [{ aspect: '改了什么', values: ['一个网址', '两个端口', '路由表和一块虚拟网卡，很长的一句'] }, { aspect: '谁会听', values: ['浏览器', '大部分 App', '几乎所有程序'] }], bottom: '一句话结论' },
    { t: 'view', kind: 'cause', chain: [{ text: '原因' }, { text: '中间' }, { text: '结果' }], flip: '反过来想：如果没有……' },
    { t: 'view', kind: 'analogy', source: '寄国际件', pairs: [{ real: '路由表', like: '桌上的便签' }, { real: '默认网关', like: '楼下快递窗口' }], breaks: '哪里不像' },
    { t: 'view', kind: 'layers', label: '从外到内', layers: [{ name: '外层', note: '说明' }, { name: '中层' }, { name: '内层' }, { name: '最里层' }] },
    { t: 'view', kind: 'instance', title: '一段代码', lang: 'js', code: 'function price(total, member) {\n  if (member && total > 100) return Math.round(total * 0.9 * 100) / 100; // 这一行比较长，用来测试横向滚动是不是在代码框里面\n  return total;\n}', marks: [{ line: 2, note: '打折' }] },
    { t: 'view', kind: 'instance', title: '设置', rows: [{ label: '端口', value: '8080' }, { label: '一个很长的值', value: 'http://127.0.0.1:8080/index.html?some=very-long-query-string-to-test-wrapping' }] },
    { t: 'view', kind: 'timeline', events: [{ when: '2016-02', what: '事件', note: '说明' }, { when: '2020-11', what: '事件二' }] },
    { t: 'view', kind: 'scale', unit: '毫秒', log: true, items: [{ name: '本机', value: 0.1 }, { name: '同城', value: 5 }, { name: '另一个大洲的服务器', value: 180 }] },
    { t: 'view', kind: 'formula', tex: 'E = mc^2', parts: [{ sym: 'E', means: '能量' }, { sym: 'c', means: '光速' }, { sym: '\\mathrm{softmax}(QK^{\\top})', means: '很长的符号，不能压到这里的字；说明里也能写 $d_k$' }], read: '能量等于质量乘以光速的平方。' },
    // 算式很长的推导：讲解要挪到算式下面
    { t: 'view', kind: 'calc', title: '很长的算式', alt: '一行', lines: [{ tex: 'V(s_0)=c\\,s_0^2=-0.3125\\times4=-1.25,\\quad V(s_1)=c\\,s_1^2=-0.3125\\times0.25=-0.078125,\\quad y=r_1+\\gamma V(s_1)', say: '这一行的讲解不能被挤成一个字一行。' }] },
    // 正文里的公式要画出来；金额、变量名、代码里的 $ 不算公式
    { t: 'text', md: '正文公式：$d_k=4$，键 $k_1=(1,1)$、$k_2=(1,-1)$，再**不除以** $\\sqrt{d_k}$，\\(a_1*b_1*c\\) 也行。\n\n$$\\hat R=\\frac{1}{T}\\sum_{t=1}^{T} z(t)$$\n\n不是公式：$5 涨到 $10，$HOME/bin:$PATH，`$x$`。' },
    { t: 'saved', path: 'files/样例.md', note: '说明' },
    // 一步步的图、截图、折叠块（课程里用的）
    { t: 'view', kind: 'steps', title: '一步步', alt: '两步', steps: [{ svg: '<svg viewBox="0 0 720 120"><rect x="20" y="20" width="200" height="80" rx="10" style="fill:var(--accent-soft)"/><text x="120" y="66" text-anchor="middle">第一步</text></svg>', md: '第一步的说明' }, { svg: '<svg viewBox="0 0 720 120"><rect x="260" y="20" width="200" height="80" rx="10" style="fill:var(--marker)"/><text x="360" y="66" text-anchor="middle">第二步</text></svg>', md: '第二步的说明，长一点，看看会不会撑出框。' }] },
    // 一张图分几页亮出来（页面上 AI 的回答用的）：底子一直在，data-step="2" 第 2 页起出来，"2-2" 只在第 2 页，"3" 第 3 页起
    { t: 'view', kind: 'steps', title: '一张图分几页亮', alt: '三页', steps: [{ md: '第一页只有底子' }, { md: '第二页多出一个框，外面亮一圈' }, { md: '第三页再多一个框，亮的那圈没了' }], svg: '<svg viewBox="0 0 720 120"><rect x="20" y="20" width="200" height="80" rx="10" style="fill:var(--accent-soft)"/><g data-step="2"><rect x="260" y="20" width="200" height="80" rx="10" style="fill:var(--sheet);stroke:var(--ink-3)"/></g><rect data-step="2-2" x="255" y="15" width="210" height="90" rx="12" style="fill:none;stroke:var(--marker);stroke-width:4"/><g data-step="3"><rect x="500" y="20" width="200" height="80" rx="10" style="fill:var(--marker)"/></g></svg>' },
    // 边讲边画：每页的话画在图里（data-say），上面不放说明；翻过去以后变淡
    { t: 'view', kind: 'steps', title: '边讲边画', alt: '三页，话在图里', steps: [{ say: '第一页的话' }, { say: '第二页的话' }, { say: '第三页的话' }], svg: '<svg viewBox="0 0 600 120"><g data-say="1"><text x="20" y="30">第一页的话</text></g><g data-step="2"><rect x="300" y="40" width="120" height="30" rx="6" style="fill:var(--accent-soft)"/></g><g data-say="2"><text x="20" y="60">第二页的话</text></g><g data-say="3"><text x="20" y="90">第三页的话</text></g></svg>' },
    { t: 'img', items: [{ src: 'media/样例.jpg', caption: '一张截图的说明，长一点看看换行' }, { src: 'media/样例二.jpg', caption: '第二张' }] },
    { t: 'fold', kind: 'quiz', title: 'Q1　一道自测题，题目比较长，看看折起来的时候怎么换行', md: '答案。' },
    // 一步步推导（算式一行行写下去）、函数图（页面照算式画，能拖）
    { t: 'view', kind: 'calc', title: '一步步推导', alt: '三行', given: [{ sym: 'w', value: '0', means: '现在的参数' }, { sym: '\\eta', value: '0.3', means: '学习率' }], lines: [{ tex: 'L(w) = (w-2)^2 + 1', say: '**损失函数**：离 2 越远越大。' }, { tex: '\\frac{dL}{dw} = 2(w-2) = -4', say: '梯度是斜率，写成 $g$ 也行。' }, { tex: 'w_{\\text{新}} = 0 - 0.3\\times(-4) = 1.2', say: '往损失变小的方向走一步。', key: true }] },
    { t: 'view', kind: 'plot', title: '函数图', alt: '抛物线和一个能拖的点', x: { label: '参数 w', min: -1, max: 5 }, params: [{ name: 'w0', label: '现在的 w', min: -1, max: 5, step: 0.1, value: 0 }], curves: [{ f: '(x-2)^2+1', label: '损失 L(w)' }], points: [{ x: 'w0', label: '现在的 w' }], tangents: [{ at: 'w0', label: '切线' }], vlines: [{ x: 2, label: '最低点' }], areas: [{ from: 1, to: 3 }], arrows: [{ from: ['w0', '(w0-2)^2+1'], to: ['w0+1', '(w0-1)^2+1'] }], readouts: [{ label: '损失', f: '(w0-2)^2+1' }], note: '拖一下看看。' },
  ],
};
// 两条备注：一条从样例回答的开头长出来、里面追问过一次；另一条是备注的备注
const notes = [
  { id: 'zz-n1', at: '9999-01-02T00:00:00Z', q: '备注里的第一个问题，问得比较长一点看看卡片里怎么换行', thread: 'zz-t1', anchor: { qa: 'zz-check', start: 0, end: 5, text: '一句话回答' },
    blocks: [{ t: 'text', md: '备注卡片里的回答，一两句。' }, { t: 'view', kind: 'compare', items: [{ name: '方案一' }, { name: '方案二' }], rows: [{ aspect: '改了什么', values: ['一个网址', '两个端口'] }] }] },
  { id: 'zz-n2', at: '9999-01-03T00:00:00Z', q: '在备注里追问', thread: 'zz-t1', blocks: [{ t: 'text', md: '追问的回答。' }, { t: 'view', kind: 'flow', actors: [{ id: 'a', name: '浏览器' }, { id: 'b', name: '家里的路由器' }], steps: [{ title: '交给路由器', from: 'a', to: 'b' }, { title: '查路由表', at: 'b' }] },
    { t: 'view', kind: 'steps', title: '卡片里边讲边画', alt: '两页，话在图里', steps: [{ say: '卡片第一页' }, { say: '卡片第二页' }], svg: '<svg viewBox="0 0 300 80"><g data-say="1"><text x="10" y="30">卡片第一页</text></g><g data-say="2"><text x="10" y="60">卡片第二页</text></g></svg>' }] },
  { id: 'zz-n3', at: '9999-01-04T00:00:00Z', q: '备注的备注', thread: 'zz-t2', anchor: { qa: 'zz-n1', start: 0, end: 4, text: '备注卡片' }, blocks: [{ t: 'text', md: '更深一层。' }] },
];
// 一页复述：复述的是样例回答，第一个回答画了两张图（第二张收进了思维模型），后面追问过一次
const tinySvg = (label) => '<svg viewBox="0 0 720 160"><rect x="20" y="40" width="300" height="80" rx="10" style="fill:var(--accent-soft);stroke:var(--accent)"/><text x="170" y="86" text-anchor="middle" font-size="16">' + label + '</text></svg>';
const retells = [
  { id: 'zz-r1', at: '9999-01-05T00:00:00Z', q: '我来讲讲：一句话回答就是先说结论，再配一张图。', thread: 'zz-rt', retell: { qa: 'zz-check' },
    blocks: [{ t: 'text', md: '讲对了一半。' }, { t: 'view', kind: 'draw', title: '你讲的模型', alt: '一个框', svg: tinySvg('你讲的') }, { t: 'view', kind: 'draw', title: '改过来的模型', alt: '一个框', svg: tinySvg('改过来的'), kept: '9999-01-05T00:00:01Z' }] },
  { id: 'zz-r2', at: '9999-01-06T00:00:00Z', q: '为什么要先说结论？', thread: 'zz-rt', blocks: [{ t: 'text', md: '复述页里的追问。' }] },
];
const qas = col('qa').concat([fixture], notes, retells);
const DATA = { qa: qas };
const KINDS = ['draw', 'steps', 'tree', 'web', 'flow', 'compare', 'cause', 'analogy', 'layers', 'instance', 'timeline', 'scale', 'formula', 'calc', 'plot'];

const probe = `<script>
window.__VL_DATA = ${JSON.stringify(DATA).replace(/</g, '\\u003c')};
window.__VL_ERRORS = [];
window.__VL_COURSE = ${JSON.stringify(!!readJson(path.join(dir, 'topic.json'))?.course)};
window.__VL_PARTS = ${JSON.stringify([...new Set(qas.filter((q) => q.lesson && typeof q.lesson === 'object').sort((x, y) => String(x.at).localeCompare(String(y.at))).map((q) => q.lesson.part))])};
window.addEventListener('error', (e) => window.__VL_ERRORS.push(String(e.message || e)));
</script>`;
const runner = `<script>
(() => {
  const out = [];
  if (!document.querySelector('button.vl-model[aria-controls="wc-ai"]') || !document.getElementById('wc-form') ||
      !document.getElementById('wc-back') || !document.getElementById('wc-options') ||
      !document.querySelector('#ask-form #jobs[hidden]') || document.getElementById('btn-stop')) {
    out.push({where:'问答',kind:'缺少模型选择或并行任务区',detail:''});
  }
  const name = (el) => el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\\s+/).join('.') : '');
  const text = (el) => (el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 40);
  const pageScroll = (where) => {
    document.querySelectorAll('.scroll').forEach((s) => { s.scrollTop = 1e7; });
    window.scrollTo(0, 1e7);
    const se = document.scrollingElement;
    if (se.scrollHeight > innerHeight + 1 || window.scrollY > 0) out.push({ where, kind: '整页会滚动', detail: 'scrollHeight ' + se.scrollHeight + ' > 视口 ' + innerHeight });
    window.scrollTo(0, 0);
  };
  // 在桌面最小宽度、中等宽度及大屏上，都要能同时看到左侧目录、正文和右侧插问。
  const layout = (where) => {
    const main = document.getElementById('main');
    if (!main) return;
    const r = main.getBoundingClientRect();
    const toc = document.querySelector('#stream > .toc');
    const card = document.querySelector('#rail .card.on, #rail .card');
    const input = document.querySelector('.composer-in')?.getBoundingClientRect();
    if (main.querySelector('.details-index, .jump-list') || document.querySelectorAll('#stream .toc').length!==1)
      out.push({where,kind:'目录重复或跑到正文上方',detail:''});
    if (innerWidth < 760) return;
    const left=toc?.getBoundingClientRect();
    if (!left || left.width<123 || left.right>r.left-14) out.push({where,kind:'目录没有留在左栏',detail:''});
    if (card && card.getBoundingClientRect().left<r.right+14) out.push({where,kind:'插问没有留在右栏',detail:''});
    if (input?.width && (Math.abs(input.left-r.left)>2 || Math.abs(input.right-r.right)>2))
      out.push({where,kind:'输入框和正文未对齐',detail:'左右偏差 '+Math.round(input.left-r.left)+' / '+Math.round(input.right-r.right)+'px'});
    const z = Math.min(1.3, Math.max(1, innerWidth / 1440));
    if (z > 1.05 && !document.documentElement.style.getPropertyValue('--wc-right') && r.width < 780 * z - 20) out.push({ where, kind: '大窗口里问答区没跟着放大', detail: '问答区宽 ' + Math.round(r.width) + '，应该有 ' + Math.round(780 * z) });
    if (toc && getComputedStyle(toc).display !== 'none' && parseFloat(getComputedStyle(toc).maxHeight) * (toc.currentCSSZoom || 1) > innerHeight - 150) out.push({ where, kind: '左边的目录放大后会超出窗口', detail: '' });
  };
  function checkStream(where) {
    where = where || '学习流';
    layout(where);
    const box = document.getElementById('stream-scroll');
    if (box.scrollWidth > box.clientWidth + 2) out.push({ where: '学习流', kind: '横向溢出', detail: '内容宽 ' + box.scrollWidth + '，可见宽 ' + box.clientWidth });
    if (where === '学习流') for (const k of ${JSON.stringify(KINDS)}) if (!document.querySelector('#stream .v-' + k)) out.push({ where, kind: '图没画出来', detail: k });
    for (const fig of document.querySelectorAll('#stream .view-fig')) {
      if (fig.scrollWidth > fig.clientWidth + 2) out.push({ where: '学习流', kind: '图比回答区宽', detail: name(fig) + '「' + text(fig) + '」' });
      for (const el of fig.querySelectorAll('*')) {
        const cs = getComputedStyle(el);
        // SVG 里的文字没有 CSS 的框，浏览器报的 scrollWidth 不可靠（同样的图，页面别处一改它就变）；这里只查 HTML 的字
        if (el instanceof SVGElement || cs.display === 'none' || cs.overflowX !== 'visible' || el.closest('pre') || el.closest('.katex, .katex-display')) continue; // 长公式能左右滑，不算撑出框
        if (el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0 && /\\S/.test(el.textContent || '')) out.push({ where: '学习流', kind: '文字撑出了框', detail: name(el) + '「' + text(el) + '」' });
      }
    }
    const graph = document.querySelector('#stream .wv-graph');
    if (graph && getComputedStyle(graph).display !== 'none') {
      const r = graph.getBoundingClientRect();
      for (const n of graph.querySelectorAll('.wn')) {
        const b = n.getBoundingClientRect();
        if (b.left < r.left - 2 || b.right > r.right + 2) out.push({ where: '学习流', kind: '关系图的节点出了边界', detail: text(n) });
      }
    }
    for (const sq of document.querySelectorAll('#stream .sq')) {
      const r = sq.getBoundingClientRect();
      for (const el of sq.querySelectorAll('.sq-arr, .sq-num')) {
        const b = el.getBoundingClientRect();
        if (b.left < r.left - 12 || b.right > r.right + 12) out.push({ where: '学习流', kind: '时序图的箭头出了边界', detail: text(el) });
      }
      if (!sq.querySelector('.sq-arr')) out.push({ where: '学习流', kind: '时序图没画出箭头', detail: '' });
    }
    for (const svg of document.querySelectorAll('#stream .dw svg')) {
      if (svg.querySelector('script, image, foreignObject, [onclick]')) out.push({ where, kind: '画的图里脚本或外部资源没去掉', detail: '' });
      for (const m of svg.querySelectorAll('[marker-end]')) { const id = (m.getAttribute('marker-end').match(/#([^)]+)/) || [])[1]; if (!id || !svg.querySelector('[id="' + id + '"]')) out.push({ where, kind: '画的图里箭头找不到', detail: id || '' }); }
      if (svg.getBoundingClientRect().width > svg.closest('.view-fig').getBoundingClientRect().width + 2) out.push({ where, kind: '画的图比回答区宽', detail: '' });
    }
    if (window.__BAD) out.push({ where, kind: '画的图里的脚本跑起来了', detail: '' });
    pageScroll(where);
  }
  const sample = () => document.querySelector('#main .qa[data-qa="zz-check"] .a');
  const wide = () => getComputedStyle(document.querySelector('#rail .card') || document.body).position === 'absolute';
  const select = (from, fromOff, to, toOff) => {
    const r = document.createRange();
    r.setStart(from, fromOff);
    r.setEnd(to, toOff);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  };
  // 按文字里的位置选中 root 里的一段
  const selectText = (root, a, b) => {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let pos = 0, s = null, e = null;
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const len = n.data.length;
      if (!s && a < pos + len) s = [n, a - pos];
      if (!e && b <= pos + len) { e = [n, b - pos]; break; }
      pos += len;
    }
    if (s && e) select(s[0], s[1], e[0], e[1]);
  };
  const question = () => document.querySelector('#main .qa[data-qa="zz-check"] .q');
  const cardsOverlap = () => {
    const cs = [...document.querySelectorAll('#rail .card')].map((c) => c.getBoundingClientRect()).sort((a, b) => a.top - b.top);
    return cs.some((c, i) => i && c.top < cs[i - 1].bottom - 1);
  };
  // 课程项目：开头那一页是这一集的笔记。三段、时间能点开视频、一步步的图能翻、折叠块和翻到的那一步重画后还在
  const course = () => document.querySelector('#main .lesson-head');
  const lessonStep = () => document.querySelector('#main .qa.lesson .st[data-key]');
  // 一张图分几页亮出来：标着 2、2-2、3 的三样东西各亮没亮
  const layer = () => sample().querySelector('.st.layer');
  const layerShown = (st) => ['2', '2-2', '3'].map((v) => { const el = st.querySelector('.st-pic [data-step="' + v + '"]'); return el && getComputedStyle(el).visibility !== 'hidden' ? '亮' : '暗'; }).join('');
  // 边讲边画的图（正文里的、侧栏卡片里的）翻到第几页
  const cardSays = () => document.querySelector('#rail .card[data-t="zz-t1"] .st.says');
  const pageOf = (st) => (st ? [...st.querySelectorAll('.st-frame')].findIndex((f) => f.classList.contains('on')) : -1);
  const seek = (st, index) => {
    const slider = st.querySelector('.scrub');
    slider.value = String(index+1);
    slider.dispatchEvent(new Event('input',{bubbles:true}));
  };
  const saysKept = (when) => {
    const a = sample().querySelector('.st.says');
    if (pageOf(a) !== 1) out.push({ where: '边讲边画', kind: when + '，正文里话在图里的一步步的图跳回了第 ' + (pageOf(a) + 1) + ' 页', detail: '' });
    if (pageOf(cardSays()) !== 1) out.push({ where: '边讲边画', kind: when + '，侧栏卡片里的一步步的图跳回了第 ' + (pageOf(cardSays()) + 1) + ' 页', detail: '' });
  };
  const openTestBranch = t => {
    const target = document.querySelector('#stream .toc button.toc-i[data-go="' + t + '"]');
    const fold = target?.closest('.outline-item')?.querySelector('[data-outline]');
    if (fold?.getAttribute('aria-expanded')==='false') fold.click();
    if (!target || target.closest('.outline-extra[hidden]')) out.push({where:'目录',kind:'展开后缺少追问',detail:t});
    else target.click();
  };
  const steps = [
    () => checkStream(),
    () => {
      const gear=document.getElementById('wc-settings'), panel=document.getElementById('wc-layout');
      if (!gear || !panel) { out.push({where:'设置',kind:'缺少布局入口',detail:''}); return; }
      const ask=document.getElementById('ask-input');
      ask.value='调整布局时保留我';
      gear.click();
      if (!panel.open) out.push({where:'设置',kind:'无法打开',detail:''});
      for (const [id,width] of [['left',294],['right',369]]) {
        const slider=document.getElementById('wc-'+id);
        slider.value=String(width);
        slider.dispatchEvent(new Event('input'));
      }
      layout('两侧调宽');
      if (innerWidth>=760 && document.getElementById('main').clientWidth<335)
        out.push({where:'设置',kind:'正文被侧栏挤得太窄',detail:''});
      if (innerWidth>=1300 && document.getElementById('rail').clientWidth<360)
        out.push({where:'设置',kind:'右侧插问宽度没有变化',detail:''});
      document.getElementById('wc-auto').click();
      document.getElementById('wc-layout-close').click();
      if (panel.open || ask.value!=='调整布局时保留我' || document.documentElement.style.getPropertyValue('--wc-left'))
        out.push({where:'设置',kind:'恢复自动布局失败或草稿丢失',detail:''});
      ask.value='';
    },
    () => {
      const nav = document.querySelector('#stream .toc .jump.fig[data-locate="zz-check"]');
      const toggle = document.getElementById('btn-outline');
      if (!nav || !toggle) { out.push({where:'本页索引',kind:'图表入口缺失',detail:''}); return; }
      const input = document.getElementById('ask-input');
      input.value = '保存这段草稿';
      const btn = nav;
      if (innerWidth < 760) {
        toggle.click();
        const box=btn.closest('.toc').getBoundingClientRect();
        if (box.left>18 || !box.width || box.right>innerWidth) out.push({where:'目录',kind:'窄屏目录没有从左侧打开',detail:''});
      }
      const fold = btn.closest('.outline-item')?.querySelector('[data-outline="zz-check"]');
      if (!fold || !btn.closest('.outline-extra[hidden]')) { out.push({where:'目录',kind:'图表和追问应默认收起',detail:''}); return; }
      fold.click();
      if (fold.getAttribute('aria-expanded')!=='true' || btn.closest('.outline-extra[hidden]')) out.push({where:'目录',kind:'展开问题后未显示图表',detail:''});
      btn.click();
      if (toggle.getAttribute('aria-expanded')!=='false' || document.activeElement !== sample().querySelector('[data-figure="' + btn.dataset.view + '"]') || input.value !== '保存这段草稿') {
        out.push({where:'本页索引',kind:'未定位到图或草稿丢失',detail:''});
      }
      input.value = '';
    },
    () => {
      // 正文里的公式画出来了，没留下 LaTeX 源码；金额、变量名、代码里的 $ 原样留着；符号表里长的符号不压到右边的字
      const p = [...sample().querySelectorAll('.a-text')].find((x) => x.textContent.includes('正文公式'));
      const bad = (kind, detail) => out.push({ where: '公式', kind, detail: detail || '' });
      if (!p) { bad('样例没画出来'); return; }
      const t = p.textContent;
      if (p.querySelectorAll('.katex').length !== 6 || !p.querySelector('.mx .katex-display')) bad('正文里的公式没画全', '应该 6 个（其中 1 个单独一行），实际 ' + p.querySelectorAll('.katex').length + ' 个');
      if (/\\\\(sqrt|hat|frac|sum)|d_k|data-tex/.test(t) || p.querySelector('.katex-error, [data-tex]')) bad('正文里露出了公式源码', t.slice(0, 80));
      if (!t.includes('$5 涨到 $10，$HOME/bin:$PATH，$x$')) bad('不是公式的 $ 被当成公式了', t.slice(-60));
      if (!p.querySelector('strong')) bad('公式旁边的加粗没了');
      for (const dt of sample().querySelectorAll('.fm-parts dt')) {
        if (!dt.querySelector('.katex')) bad('符号表里的符号没画出来', text(dt));
        if (dt.getBoundingClientRect().right > dt.nextElementSibling.getBoundingClientRect().left + 1 || (dt.scrollWidth > dt.clientWidth + 2 && innerWidth > 700)) bad('符号压到了右边的字', text(dt));
      }
    },
    () => {
      // 一步步推导：算式再长，旁边讲解的那一列也不能被挤成一条（一个字一行）
      for (const c of document.querySelectorAll('#stream .cl')) for (const x of c.querySelectorAll('.cl-say')) {
        if (!x.closest('.st-off') && x.textContent && c.clientWidth > 300 && x.clientWidth < 200) { out.push({ where: '一步步推导', kind: '讲解被算式挤成了一条', detail: '宽 ' + x.clientWidth + '：' + text(x) }); break; }
      }
    },
    () => {
      // 一次只展开一行，追问前面的算式时仍保留阅读进度。
      const st = sample().querySelector('.st.calc');
      if (!st) { out.push({ where: '一步步推导', kind: '没画出来', detail: '' }); return; }
      const shown = () => [...st.querySelectorAll('.cl-row')].map((r) => (r.classList.contains('st-off') || getComputedStyle(r.querySelector('.cl-tex')).visibility === 'hidden' ? '藏' : '露')).join('');
      const original = st.textContent;
      const expect = (v,name) => { if (shown() !== v) out.push({ where:'推导',kind:name,detail:shown() }); };
      expect('露藏藏','没有从第一行开始');
      const next=st.querySelector('.advance');
      if(next.getAttribute('aria-label')!=='下一步'||st.querySelector('[data-read]')) out.push({where:'推导',kind:'多余的读法切换或缺少下一步',detail:''});
      const buttonOffset=()=>next.getBoundingClientRect().top-st.closest('.view-fig').getBoundingClientRect().top;
      const y=buttonOffset();
      const ref=document.getElementById('ref');
      const input=document.getElementById('ask-input');
      input.value='自己的问题';
      next.click();
      if (!ref.hidden || document.activeElement===input || input.value!=='自己的问题') out.push({where:'推导',kind:'下一步触发追问或覆盖草稿',detail:''});
      input.value='';
      seek(st,2);
      if (!ref.hidden) out.push({where:'推导',kind:'拖进度条时出现了引用',detail:''});
      expect('露露露','拖动没有跳到最后一行');
      if (next.getAttribute('aria-label') !== '重看') out.push({where:'推导',kind:'最后一行没有重看按钮',detail:''});
      st.querySelector('[data-line="1"]').click();
      expect('露露露','追问前一行导致后面的内容消失');
      if (!input.value.includes('推出来') || !document.getElementById('ref-text').textContent.includes('第 2 步')) out.push({where:'推导',kind:'追问没有引用选中的行',detail:''});
      const chosen=document.getElementById('ref-text').title;
      st.querySelector('.rewind').click();
      next.click();
      if (ref.hidden || document.getElementById('ref-text').title!==chosen || !input.value.includes('推出来'))
        out.push({where:'推导',kind:'翻页覆盖了手动选择的追问',detail:''});
      input.value = '';
      document.getElementById('clear-ref').click();
      next.click();
      expect('露藏藏','重看未回到第一行');
      if (original !== st.textContent) out.push({where:'推导',kind:'切换步骤影响了选区',detail:''});
      const want = ['露藏藏', '露露藏', '露露露'];
      for (let k = 0; k < 3; k++) {
        if (k) st.querySelector('.advance').click();
        if (!ref.hidden || st.querySelector('.meter').dataset.progress !== (k+1) + ' / 3') out.push({where:'推导',kind:'翻页改变了引用或没有更新步数',detail:''});
        if (shown() !== want[k]) out.push({ where: '一步步推导', kind: '第 ' + (k + 1) + ' 页露出来的行不对', detail: '应该' + want[k] + '，实际' + shown() });
      }
      if (!st.querySelector('.cl-row:first-child .cl-say').classList.contains('st-said')) out.push({ where: '一步步推导', kind: '翻过去以后，前一行的话没变淡', detail: '' });
      if (!st.querySelector('.cl-row.key .katex')) out.push({ where: '一步步推导', kind: '得数那一行没点亮，或者公式没画出来', detail: '' });
      if (!st.querySelector('.cl-given .katex')) out.push({ where: '一步步推导', kind: '已知的量没画出来', detail: '' });
      if(Math.abs(buttonOffset()-y)>2||next.offsetWidth<60) out.push({where:'推导',kind:'展开后按钮跳动或宽度不足',detail:''});
      seek(st,0);
    },
    () => {
      // 函数图：页面照算式画出曲线和点；拖滑块，点跟着动、读数跟着变，回答里的文字一个字不变（标记、备注的位置靠它）
      const box = sample().querySelector('.pl');
      if (!box) { out.push({ where: '函数图', kind: '没画出来', detail: '' }); return; }
      const svg = box.querySelector('svg.pl-svg');
      if (!svg.querySelector('path[d^="M"]') || !svg.querySelector('circle')) out.push({ where: '函数图', kind: '曲线或点没画出来', detail: '' });
      const input = box.querySelector('.pl-p input');
      if (!input) { out.push({ where: '函数图', kind: '没有能拖的滑块', detail: '' }); return; }
      const cx = () => (svg.querySelector('circle') || {}).getAttribute?.('cx');
      const before = [cx(), box.querySelector('.pl-r') && box.querySelector('.pl-r').dataset.v, sample().textContent];
      input.value = '3';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const after = [cx(), box.querySelector('.pl-r') && box.querySelector('.pl-r').dataset.v, sample().textContent];
      if (!document.getElementById('ref').hidden) out.push({where:'函数图',kind:'拖动参数触发了追问',detail:''});
      box.closest('.view-fig').querySelector('[data-ask-figure]')?.click();
      if (!document.getElementById('ref-text').textContent.includes('现在的 w=3')) out.push({where:'函数图',kind:'追问缺少当前参数',detail:''});
      if (before[0] === after[0]) out.push({ where: '函数图', kind: '拖了滑块，点没动', detail: '' });
      if (before[1] === after[1]) out.push({ where: '函数图', kind: '拖了滑块，读数没变', detail: String(before[1]) });
      if (before[2] !== after[2]) out.push({ where: '函数图', kind: '拖滑块改动了回答里的文字（标记、备注的位置会错开）', detail: '' });
      input.value = '0';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      if (!document.getElementById('ref-text').textContent.includes('现在的 w=3')) out.push({where:'函数图',kind:'调整参数改写了已选引用',detail:''});
      document.getElementById('clear-ref').click();
      // 问题带的图：问题下面一排图，不混进问题的文字（问题里的标记靠文字位置）
      const qa = document.querySelector('#main .qa[data-qa="zz-check"]');
      if (!qa.querySelector('.q-imgs img[src="media/up-zzcheck1.png"]')) out.push({ where: '问题带的图', kind: '问题下面没显示他贴的图', detail: '' });
      if (qa.querySelector('.q').textContent !== '（排版检查用的样例：11 种图）') out.push({ where: '问题带的图', kind: '图混进了问题的文字', detail: qa.querySelector('.q').textContent });
      // 打开资料只显示折叠的条目，目录浏览在点击添加之后出现。
      const btn = document.getElementById('btn-src');
      if (!btn) { out.push({ where: '资料', kind: '顶栏没有「资料」按钮', detail: '' }); return; }
      btn.click();
      if (document.getElementById('modal').hidden || document.getElementById('modal-title').textContent !== '资料' || !document.querySelector('#modal-body .src .src-add')) out.push({ where: '资料', kind: '点「资料」没打开资料弹窗', detail: '' });
      if(document.querySelector('#modal-body .src-dirs,#modal-body .src-i[open]'))out.push({where:'资料',kind:'首次打开提前展示目录或详情'});
      document.querySelector('#modal-body [data-src-add]')?.click();
      const back=document.querySelector('#modal-body [data-src-back]');
      if(!back)out.push({where:'资料',kind:'添加时缺少返回入口'});
      back?.click();
      document.getElementById('modal-close').click();
      if (!document.getElementById('modal').hidden) out.push({ where: '资料', kind: '资料弹窗关不掉', detail: '' });
    },
    () => {
      // 一张图分几页亮出来：只有一张图；第一页只有底子，翻一页多一样，只在第 2 页的那圈到第 3 页藏起来；最后停在第 2 页，看重画后还在不在
      const st = layer();
      if (!st) { out.push({ where: '一张图分几页亮', kind: '没画出来', detail: '' }); return; }
      if (st.querySelectorAll('svg').length !== 1) out.push({ where: '一张图分几页亮', kind: '应该只有一张图', detail: String(st.querySelectorAll('svg').length) });
      const want = ['暗暗暗', '亮亮暗', '亮暗亮'];
      for (let k = 0; k < 3; k++) {
        if (k) st.querySelector('.advance').click();
        const got = layerShown(st);
        if (got !== want[k]) out.push({ where: '一张图分几页亮', kind: '第 ' + (k + 1) + ' 页亮出来的东西不对', detail: '应该' + want[k] + '，实际' + got });
        const cap = [...st.querySelectorAll('.st-frame')].findIndex((f) => f.classList.contains('on'));
        if (cap !== k) out.push({ where: '一张图分几页亮', kind: '第 ' + (k + 1) + ' 页的说明没换', detail: String(cap) });
      }
      seek(st,1);
    },
    () => {
      // 边讲边画：图上面没有说明；这一页的话亮着，前面几页的变淡，后面的还没出来
      const st = sample().querySelector('.st.says');
      if (!st) { out.push({ where: '边讲边画', kind: '没画出来（或图上面还放着说明）', detail: '' }); return; }
      if ([...st.querySelectorAll('.st-cap')].some((el) => el.offsetParent)) out.push({ where: '边讲边画', kind: '图上面不该再有说明', detail: '' });
      const said = () => ['1', '2', '3'].map((n) => { const el = st.querySelector('.st-pic [data-say="' + n + '"]'); return !el || getComputedStyle(el).visibility === 'hidden' ? '无' : el.classList.contains('st-said') ? '淡' : '新'; }).join('');
      const want = ['新无无', '淡新无', '淡淡新'];
      for (let k = 0; k < 3; k++) {
        if (k) st.querySelector('.advance').click();
        if (said() !== want[k]) out.push({ where: '边讲边画', kind: '第 ' + (k + 1) + ' 页的话不对', detail: '应该' + want[k] + '，实际' + said() });
      }
      // 停在第 2 页，侧栏卡片里的那张也翻到第 2 页：看重画（标记、点「追问这段」）后还在不在
      seek(st,1);
      const cst = cardSays();
      if (!cst) out.push({ where: '边讲边画', kind: '侧栏卡片里的一步步的图没画出来', detail: '' });
      else seek(cst,1);
    },
    () => {
      // 过程图用同一根进度轴，开头时禁用回看。
      const st = sample().querySelector('.st');
      if (!st) { out.push({ where: '一步步的图', kind: '没画出来', detail: '' }); return; }
      if (!st.querySelector('.rewind').disabled) out.push({ where: '一步步的图', kind: '在起点仍能退回', detail: '' });
      st.querySelector('.advance').click();
      const on = [...st.querySelectorAll('.st-frame')].findIndex((f) => f.classList.contains('on'));
      if (!document.getElementById('ref').hidden) out.push({where:'过程图',kind:'下一步不应该开启追问',detail:''});
      st.closest('.view-fig').querySelector('[data-ask-figure]')?.click();
      if (!document.getElementById('ref-text').textContent.includes('第 2 步')) out.push({where:'过程图',kind:'点击问号未带入当前步骤',detail:''});
      document.getElementById('clear-ref').click();
      if (on !== 1) out.push({ where: '一步步的图', kind: '点击继续推演没有切换到第二张', detail: String(on) });
      st.querySelector('.rewind').click();
      if (pageOf(st)!==0 || st.querySelector('.scrub').value!=='1') out.push({where:'过程图',kind:'回看按钮与进度轴不同步',detail:''});
      seek(st,1);
      if (!course()) { if (window.__VL_COURSE) out.push({ where: '课程', kind: '这是课程项目，开头那一页却没画成这一集的笔记', detail: '' }); return; }
      // 笔记里有几段（预习、复习，以前做的还有学），页面上就分几段；顶栏只列这几段
      const want = [...new Set((window.__VL_PARTS || []))];
      const got = [...document.querySelectorAll('#main .part')].map((h) => h.id.slice(5));
      if (got.join() !== want.join()) out.push({ where: '课程', kind: '分段和笔记对不上', detail: '笔记里 ' + want.join('、') + '，页面上 ' + got.join('、') });
      if (document.getElementById('parts-nav').hidden) out.push({ where: '课程', kind: '顶栏没有分段', detail: '' });
      const shown = [...document.querySelectorAll('#parts-nav [data-part]')].filter((x) => !x.hidden).map((x) => x.dataset.part);
      if (shown.join() !== want.join()) out.push({ where: '课程', kind: '顶栏的分段和笔记对不上', detail: '笔记里 ' + want.join('、') + '，顶栏 ' + shown.join('、') });
      if (document.querySelector('#main .lesson-head .ts')) out.push({ where: '课程', kind: '标题里的视频长度也变成了链接', detail: '' });
      const ts = document.querySelector('#main .qa.lesson .a .ts');
      if (!ts) { out.push({ where: '课程', kind: '笔记里的时间没变成链接', detail: '' }); return; }
      ts.click();
      const vid = document.getElementById('vid');
      if (vid.hidden) out.push({ where: '课程', kind: '点时间没打开视频', detail: '' });
      else if (vid.dataset.at !== ts.dataset.ts) out.push({ where: '课程', kind: '点时间，视频没跳到那里', detail: vid.dataset.at + ' ≠ ' + ts.dataset.ts });
      document.getElementById('vid-close').click();
      if (!vid.hidden) out.push({ where: '课程', kind: '视频关不掉', detail: '' });
      // 笔记里的一步步的图翻到第二张，折叠块打开，再标记一处（页面会整个重画）
      const lst = lessonStep();
      if (lst) lst.querySelector('.advance').click();
      const fold = document.querySelector('#main .qa.lesson details.fold');
      if (fold) fold.open = true;
    },
    () => {
      if (!course()) return;
      const t = document.querySelector('#main .qa.lesson .a-text');
      if (t) selectText(t, 0, 4);
    },
    () => {
      if (!course()) return;
      const b = !document.getElementById('selbar').hidden && document.querySelector('#selbar [data-sb="mark"]');
      if (b) b.click(); else { out.push({ where: '课程', kind: '笔记里选中文字没出工具条', detail: '' }); getSelection().removeAllRanges(); }
    },
    () => {
      if (!course()) return;
      if (!document.querySelector('#main .qa.lesson mark.hl')) out.push({ where: '课程', kind: '笔记里标记不上', detail: '' });
      const lst = lessonStep();
      if (lst && !lst.querySelectorAll('.st-frame')[1].classList.contains('on')) out.push({ where: '课程', kind: '页面重画后，一步步的图回到了第一步', detail: '' });
      const fold = document.querySelector('#main .qa.lesson details.fold');
      if (fold && !fold.open) out.push({ where: '课程', kind: '页面重画后，打开的折叠块又合上了', detail: '' });
      checkStream('课程');
    },
    () => {
      if (!sample().querySelector('mark.hl')) out.push({ where: '开头那页', kind: '存下的标记没显示', detail: '' });
      const cm = sample().querySelector('.cm[data-t="zz-t1"]');
      const card = document.querySelector('#rail .card[data-t="zz-t1"]');
      if (!cm || !card) { out.push({ where: '开头那页', kind: '备注没显示', detail: (cm ? '' : '原文没划线 ') + (card ? '' : '侧栏没卡片') }); return; }
      if (wide() && Math.abs(card.getBoundingClientRect().top - cm.getBoundingClientRect().top) > 60) out.push({ where: '开头那页', kind: '备注卡片没对齐引用的那段', detail: '' });
      if (cardsOverlap()) out.push({ where: '开头那页', kind: '备注卡片叠在一起', detail: '' });
      cm.click();
    },
    () => {
      const card = document.querySelector('#rail .card[data-t="zz-t1"]');
      if (!card.classList.contains('on')) out.push({ where: '开头那页', kind: '点划线的文字，卡片没点开', detail: '' });
      if (getComputedStyle(card.querySelector('.card-input')).display === 'none') out.push({ where: '开头那页', kind: '点开的卡片没有追问框', detail: '' });
      // 选中样例回答里一段跨了粗体的文字，标记
      const t = sample().querySelector('.a-text');
      select(t.querySelector('strong').firstChild, 0, t.querySelector('code').firstChild, 2);
    },
    () => {
      const bar = document.getElementById('selbar');
      if (bar.hidden) { out.push({ where: '选中', kind: '选中文字后没出工具条', detail: '' }); return; }
      const n = sample().querySelectorAll('mark.hl').length;
      bar.querySelector('[data-sb="mark"]').click();
      if (sample().querySelectorAll('mark.hl').length <= n) out.push({ where: '选中', kind: '点「标记」没标上', detail: '' });
      // 在图里选中一段，追问这段：侧栏出一张新卡片，带输入框
      const el = sample().querySelector('.v-cause .ca-n');
      select(el.firstChild, 0, el.firstChild, el.firstChild.data.length);
    },
    () => {
      // 标记过一次，页面整个重画了：一张图分几页亮的那块还停在第 2 页
      const st = layer();
      if (st && layerShown(st) !== '亮亮暗') out.push({ where: '一张图分几页亮', kind: '页面重画后没停在翻到的那一页', detail: layerShown(st) });
      saysKept('标记以后');
      const bar = document.getElementById('selbar');
      if (bar.hidden) { out.push({ where: '选中', kind: '在图里选中文字后没出工具条', detail: '' }); return; }
      const previous=document.getElementById('main').getBoundingClientRect();
      bar.querySelector('[data-sb="note"]').click();
      layout('刚插入问题');
      const current=document.getElementById('main').getBoundingClientRect();
      if (innerWidth>=760 && (Math.abs(previous.left-current.left)>16 || Math.abs(previous.width-current.width)>16))
        out.push({where:'选中',kind:'插问时正文位置跳动',detail:''});
      saysKept('点「追问这段」以后');
      const card = document.querySelector('#rail .card.on');
      if (!card || !card.querySelector('.card-input') || document.activeElement !== card.querySelector('.card-input')) out.push({ where: '选中', kind: '点「追问这段」后侧栏没出新备注、或输入框没聚焦', detail: '' });
      if (cardsOverlap()) out.push({ where: '选中', kind: '新备注和别的卡片叠在一起', detail: '' });
      // 单击侧栏的卡片：展开成整页
      const c1 = document.querySelector('#rail .card[data-t="zz-t1"]');
      if (!c1.querySelector('[data-cpick]')) out.push({ where: '备注', kind: '卡片上没有标颜色的小圆圈', detail: '' });
      c1.querySelector('.card-quote').click();
    },
    () => {
      // 备注展开成整页
      if (!document.querySelector('#main .thread-head')) out.push({ where: '备注页', kind: '单击卡片没展开成整页（没显示引用的那段）', detail: '' });
      if (!document.querySelector('#main .qa[data-qa="zz-n1"]') || !document.querySelector('#main .qa[data-qa="zz-n2"]')) out.push({ where: '备注页', kind: '备注里的问答没显示', detail: '' });
      // 左边够宽时放本页目录；不够宽时问答最上面放「这一页是怎么来的」。只显示其中一个
      const vis = (el) => !!el && el.offsetParent !== null;
      const toc = document.querySelector('#stream .toc'), inl = document.querySelector('#stream .trail.inline');
      if (vis(toc) === vis(inl)) out.push({ where: '备注页', kind: '左边的目录和问答上面的路径应该正好显示一个', detail: (vis(toc) ? '目录 ' : '') + (vis(inl) ? '路径' : '') });
      if (vis(toc)) {
        if (!toc.querySelector('.toc-i.now[data-go="zz-t1"]') || !toc.querySelector('[data-source="zz-check"]')) out.push({ where: '目录', kind: '没标出当前页和原题', detail: '' });
        if (!toc.querySelector('[data-entry="zz-n1"] .outline-extra[hidden] .toc-i[data-go="zz-t2"]') ||
            !toc.querySelector('[data-entry="zz-n2"]') || toc.querySelector('[data-entry="zz-check"]')) {
          out.push({where:'目录',kind:'目录应只列本页问题，追问折叠在对应的原题下',detail:''});
        }
        // 贴着左边，离正文有空隙；不出滚动条
        if (toc.getBoundingClientRect().right > document.getElementById('main').getBoundingClientRect().left - 16) out.push({ where: '目录', kind: '目录贴着正文，太挤', detail: '' });
        if (toc.scrollWidth > toc.clientWidth + 2) out.push({ where: '目录', kind: '目录出了滚动条', detail: '' });
      }
      if (vis(inl)) {
        const li = inl.querySelectorAll('li');
        if (li.length !== 2 || !li[1].classList.contains('now') || !li[0].querySelector('button[data-go=""]')) out.push({ where: '备注页', kind: '「这一页是怎么来的」不对', detail: inl.textContent });
      }
      if (!document.querySelector('#crumbs .source-chip[data-source="zz-check"]')) out.push({where:'追问',kind:'顶栏缺少回主线的原题入口',detail:''});
      if (document.querySelectorAll('#crumbs .crumb').length !== 1) out.push({ where: '备注页', kind: '顶栏里还挤着整条路径', detail: document.getElementById('crumbs').textContent });
      // 在页顶给这一页标红：页顶、路径里这一页都变红
      const hp = document.querySelector('#main .thread-head [data-cpick]');
      if (!hp) out.push({ where: '颜色', kind: '备注页顶上没有标颜色的小圆圈', detail: '' });
      else {
        hp.click();
        const red = document.querySelector('#cpop:not([hidden]) [data-color="red"]');
        const n = document.querySelectorAll('#cpop .sw').length;
        if (n < 16) out.push({ where: '颜色', kind: '颜色太少，至少要 16 种', detail: '现在 ' + n + ' 种' });
        if (!red) out.push({ where: '颜色', kind: '点小圆圈没出色块', detail: '' });
        else {
          red.click();
          if (!document.getElementById('cpop').hidden) out.push({ where: '颜色', kind: '选了颜色，色块没收起', detail: '' });
          if (!document.querySelector('#main .thread-head[data-tag="red"]')) out.push({ where: '颜色', kind: '标了红，页顶没变红', detail: '' });
          if (!document.querySelector('#stream .trail li.now[data-tag="red"]') || !document.querySelector('#stream .toc-i[data-go="zz-t1"][data-tag="red"]')) out.push({ where: '颜色', kind: '标了红，路径或目录里这一页没变红', detail: '' });
          // 页顶引用那段放进一个淡红色块；页面背景不动，也不用渐变
          const RED = 'rgb(254, 235, 236)';
          const hd = getComputedStyle(document.querySelector('#main .thread-head'));
          if (hd.backgroundColor !== RED) out.push({ where: '颜色', kind: '标了红，页顶引用那段没放进淡红色块', detail: hd.backgroundColor });
          const sc = getComputedStyle(document.getElementById('stream-scroll'));
          if (sc.backgroundColor !== 'rgba(0, 0, 0, 0)' || sc.backgroundImage !== 'none') out.push({ where: '颜色', kind: '标了色的页，整个页面背景也变了色', detail: sc.backgroundColor + ' ' + sc.backgroundImage.slice(0, 40) });
        }
      }
      if (!document.querySelector('#rail .card[data-t="zz-t2"]')) out.push({ where: '备注页', kind: '备注的备注没显示在侧栏', detail: '' });
      if (document.querySelector('#rail .card.on')) out.push({ where: '备注页', kind: '换页后上一页的新备注还在', detail: '' });
      checkStream('备注页');
      document.getElementById('btn-map').click();
    },
    () => {
      const mv = document.getElementById('mapview');
      if (mv.hidden) { out.push({ where: '地图', kind: '没打开', detail: '' }); return; }
      const sc=document.getElementById('map-scroll');
      const questionIds=()=>[...sc.querySelectorAll('.map-question')].map(b=>b.dataset.qa).join();
      if (questionIds()!=='zz-n1,zz-n2' || !sc.querySelector('.map-question[aria-current="location"]')) out.push({where:'地图',kind:'打开后未定位到正在看的支线',detail:questionIds()});
      const nested=mv.querySelector('[data-stop="zz-n1"] [data-route="zz-t2"]');
      if (!nested) { out.push({where:'地图',kind:'子线与来源未关联',detail:''}); return; }
      nested.click();
      if (questionIds()!=='zz-n3' || !mv.querySelector('#map-path [data-route="zz-t1"]')) out.push({where:'地图',kind:'嵌套路线缺失来源',detail:''});
      if(sc.scrollWidth>sc.clientWidth+2) out.push({where:'地图',kind:'路线横向溢出',detail:''});
      mv.querySelector('#map-locate').click();
      const mp = mv.querySelector('.mcpick[data-cpick="zz-t2"]');
      if (!mp) out.push({ where: '颜色', kind: '地图里的块没有标颜色的小圆圈', detail: '' });
      else {
        mp.click();
        const g = document.querySelector('#cpop:not([hidden]) [data-color="green"]');
        if (!g) out.push({ where: '颜色', kind: '地图里点小圆圈没出色块', detail: '' });
        else {
          g.click();
          if (mv.hidden) out.push({ where: '颜色', kind: '在地图里标颜色，地图关掉了', detail: '' });
          if (!mv.querySelector('.spur[data-tag="green"] [data-route="zz-t2"]')) out.push({ where: '颜色', kind: '在地图里标了绿，那一块没变绿', detail: '' });
        }
      }
      const field=mv.querySelector('#map-query');
      field.value='备注的备注';
      field.dispatchEvent(new Event('input',{bubbles:true}));
      if (!mv.querySelector('.map-question[data-qa="zz-n3"]') || !mv.querySelector('mark')) out.push({where:'地图',kind:'查不到嵌套问题',detail:''});
      mv.querySelector('#map-locate').click();
      mv.querySelector('#map-path [data-route=""]').click();
      if(!sc.querySelector('.spur[data-tag="red"] [data-route="zz-t1"]')) out.push({where:'地图',kind:'没有保留支线颜色',detail:''});
      if(!sc.querySelector('[data-stop="zz-check"] [data-route="zz-rt"]')) out.push({where:'地图',kind:'复述未关联原问题',detail:''});
      if(sc.scrollWidth>sc.clientWidth+2) out.push({where:'地图',kind:'主线横向溢出',detail:''});
      mv.querySelector('.map-question[data-qa="zz-check"]').click();
    },
    () => {
      if (!document.getElementById('mapview').hidden) out.push({ where: '地图', kind: '点了一行没关', detail: '' });
      if (document.querySelector('#main .thread-head') || !document.querySelector('#main .qa[data-qa="zz-check"]')) out.push({ where: '地图', kind: '点问题没跳回它那一页', detail: '' });
      if (!document.querySelector('#rail .card[data-t="zz-t1"][data-tag="red"]') || !document.querySelector('#main .cm[data-t="zz-t1"][data-tag="red"]')) out.push({ where: '颜色', kind: '标了红的备注，卡片或原文里划线的那段没变红', detail: '' });
      else if (getComputedStyle(document.querySelector('#rail .card[data-t="zz-t1"]')).backgroundColor !== 'rgb(254, 235, 236)') out.push({ where: '颜色', kind: '标了红的卡片，没有整块上色', detail: '' });
      if (document.getElementById('stream-scroll').dataset.tag) out.push({ where: '颜色', kind: '回到没标色的开头那一页，背景还带着颜色', detail: '' });
      pageScroll('来回跳之后');
      // 点一处已有的标记：要出「取消标记」，松开鼠标后的那次检查不能把工具条收回去
      if (!question().querySelector('mark.hl')) out.push({ where: '标记', kind: '存下的问题标记没显示', detail: '' });
      const mk = sample().querySelector('mark.hl');
      if (!mk) { out.push({ where: '标记', kind: '找不到回答里已有的标记', detail: '' }); return; }
      getSelection().removeAllRanges();
      mk.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      mk.click();
      // 工具条出来后页面滚了一下（比如刚跳过来、回答正在往下写）：工具条要还在
      document.getElementById('stream-scroll').dispatchEvent(new Event('scroll'));
    },
    () => {
      const bar = document.getElementById('selbar');
      const un = !bar.hidden && bar.querySelector('[data-sb="unmark"]');
      if (!un) { out.push({ where: '标记', kind: '点标记后没出「取消标记」（或一出来就被收回去了）', detail: '' }); return; }
      const n = sample().querySelectorAll('mark.hl').length;
      un.click();
      if (sample().querySelectorAll('mark.hl').length >= n) out.push({ where: '标记', kind: '点「取消标记」没取消', detail: '' });
      selectText(question(), 6, 9);
    },
    () => {
      const bar = document.getElementById('selbar');
      if (bar.hidden) { out.push({ where: '标记', kind: '在问题里选中文字后没出工具条', detail: '' }); return; }
      if (bar.querySelector('[data-sb="note"]')) out.push({ where: '标记', kind: '问题里的工具条不该有「追问这段」', detail: '' });
      const n = question().querySelectorAll('mark.hl').length;
      bar.querySelector('[data-sb="mark"]').click();
      if (question().querySelectorAll('mark.hl').length <= n) out.push({ where: '标记', kind: '在问题里点「标记」没标上', detail: '' });
      document.getElementById('btn-map').click();
    },
    () => {
      const mv = document.getElementById('mapview');
      if (!mv.querySelector('.map-mark[data-qa="zz-check"][data-in="q"]')) out.push({ where: '地图', kind: '问题里的标记不在地图里', detail: '' });
      const a = mv.querySelector('.map-mark[data-qa="zz-check"][data-in="a"]');
      if (!a) { out.push({ where: '地图', kind: '回答里的标记不在地图里', detail: '' }); return; }
      a.click();
    },
    () => {
      if (!document.getElementById('mapview').hidden) out.push({ where: '地图', kind: '点了标记节点没关', detail: '' });
      const f = document.querySelector('#main .flash');
      if (!f || !(f.matches('.hl') || f.querySelector('.hl'))) out.push({ where: '地图', kind: '点了标记节点，没跳到那处标记', detail: '' });
      // 返回：一步步退回去。这一步是在同一页里跳到标记，退一步还在开头那一页
      const b = document.getElementById('btn-back');
      if (!b || b.disabled) { out.push({ where: '返回', kind: '跳过几次了，「返回」还是灰的', detail: '' }); return; }
      b.click();
    },
    () => {
      if (document.querySelector('#main .thread-head')) out.push({ where: '返回', kind: '在同一页里跳过去，退一步却换了页', detail: '' });
      document.getElementById('btn-back').click();
    },
    () => {
      if (!document.querySelector('#main .thread-head') || !document.querySelector('#stream .trail li.now')) out.push({ where: '返回', kind: '没退回之前看的备注页', detail: '' });
      document.getElementById('btn-map').click();
    },
    () => {
      const b = document.getElementById('btn-back');
      if (b.disabled) { out.push({ where: '返回', kind: '开着地图时「返回」是灰的', detail: '' }); return; }
      b.click();
      if (!document.getElementById('mapview').hidden) out.push({ where: '返回', kind: '开着地图时点「返回」没关上地图', detail: '' });
      if (!document.querySelector('#main .thread-head')) out.push({ where: '返回', kind: '关地图时换了页', detail: '' });
      b.click();
    },
    () => {
      if (document.querySelector('#main .thread-head')) out.push({ where: '返回', kind: '没退回开头那一页', detail: '' });
      // 退到进项目的第一步：「返回」还能点，带人出项目（回首页或这门课的页），不是灰的
      const bb = document.getElementById('btn-back');
      if (bb.disabled || !/^回到(首页|这门课的每一集)$/.test(bb.title)) out.push({ where: '返回', kind: '退到最开始了，「返回」是灰的或不带人出项目', detail: bb.title });
      // 主线上只有当前问题的直接支线。逐层进入后，顶栏仍指向最初的问题。
      const toc = document.querySelector('#stream .toc');
      if (!toc?.querySelector('[data-entry="zz-check"] .toc-i[data-go="zz-t1"]') || toc.querySelector('[data-go="zz-t2"]')) {
        out.push({where:'目录',kind:'主线应只挂直接追问',detail:''});return;
      }
      if (!toc.querySelector('.toc-i.now[data-go=""]')) out.push({ where: '目录', kind: '在开头那页，没标出这一页', detail: '' });
      openTestBranch('zz-t1');openTestBranch('zz-t2');
    },
    () => {
      if (!document.querySelector('#main .thread-head') || !document.querySelector('#main .qa[data-qa="zz-n3"]')) out.push({ where: '目录', kind: '点目录里的一页，没跳过去', detail: '' });
      if (!document.querySelector('#stream .toc .toc-i.now[data-go="zz-t2"]') || !document.querySelector('#stream .toc .toc-i[data-go="zz-t1"]')) out.push({ where: '目录', kind: '跳过去以后目录不全，或没标出这一页', detail: '' });
      const origin = document.querySelector('#crumbs .source-chip[data-source="zz-check"]');
      if (!origin) out.push({where:'追问',kind:'嵌套追问丢失最初的原题',detail:''});
      origin?.click();
    },
    () => {
      // 往上走（点标题回开头那一页）不记新的一步，退回之前在开头那一页的那一步；不然「返回」会把人带回刚离开的备注页
      if (document.querySelector('#main .thread-head')) out.push({ where: '返回', kind: '点标题没回到开头那一页', detail: '' });
      if (!history.state || history.state.i !== 0) out.push({ where: '返回', kind: '点标题回开头那一页，多记了一步，「返回」会绕回刚离开的备注页', detail: 'i=' + (history.state && history.state.i) });
      // 新标签页直接打开一页备注的备注（没有上一步可退）：「返回」一层层往上走
      history.replaceState({ i: 0, t: 'zz-t2', pages: [] }, '', '#t=zz-t2');
      dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
    },
    () => {
      const b = document.getElementById('btn-back');
      if (!document.querySelector('#main .qa[data-qa="zz-n3"]')) { out.push({ where: '返回', kind: '没打开备注的备注那一页', detail: '' }); return; }
      if (b.disabled) out.push({ where: '返回', kind: '直接打开的备注页，「返回」是灰的', detail: '' });
      b.click();
    },
    () => {
      if (!document.querySelector('#main .thread-head') || !document.querySelector('#main .qa[data-qa="zz-n1"]')) out.push({ where: '返回', kind: '直接打开的备注页点「返回」，没回到它出自的那一页', detail: '' });
      document.getElementById('btn-back').click();
    },
    () => {
      if (document.querySelector('#main .thread-head') || !document.querySelector('#main .qa[data-qa="zz-check"]')) out.push({ where: '返回', kind: '再点「返回」，没回到开头那一页', detail: '' });
      if (!history.state || history.state.i !== 0) out.push({ where: '返回', kind: '一层层往上走时多记了步', detail: 'i=' + (history.state && history.state.i) });
    },
    () => {
      // 复述和快捷追问随回答显示，必须在标记、备注计算范围之外。
      const actions = sample().closest('.qa').querySelector('.got .follows');
      const ic = actions?.querySelector('.rt[data-retell="zz-check"]');
      if (!ic || !ic.classList.contains('on') || ic.textContent !== '复述' || !ic.offsetWidth || sample().contains(ic)) {
        out.push({ where:'复述', kind:'缺少常显复述按钮，或按钮混进了原文', detail:'' }); return;
      }
      const input = document.getElementById('ask-input');
      actions.querySelector('[data-follow="quiz"]').click();
      if (!input.value.includes('先让我答') || document.getElementById('ref').hidden || document.querySelector('.pending')) {
        out.push({ where:'快捷追问', kind:'考考我没有先填好带引用的草稿', detail:'' });
      }
      input.value = '我的提问';
      actions.querySelector('[data-follow="example"]').click();
      if (input.value !== '我的提问') out.push({ where:'快捷追问', kind:'替换了没写完的草稿', detail:'' });
      input.value = '';
      input.dispatchEvent(new Event('input'));
      document.getElementById('clear-ref').click();
      if (!document.getElementById('ref').hidden) out.push({ where:'快捷追问', kind:'引用无法取消', detail:'' });
      if (document.getElementById('btn-retells').hidden) out.push({ where: '复述', kind: '有过复述，顶栏没有「复述」', detail: '' });
      ic.click();
    },
    () => {
      // 复述页：看不到原来的回答；里面的问答都在；每张自己画的图都能收进思维模型，收过的标出来
      if (!document.querySelector('#main .rt-head')) { out.push({ where: '复述页', kind: '点复述图标，没打开那页复述', detail: '' }); return; }
      if (!document.querySelector('#main .qa[data-qa="zz-r1"]') || !document.querySelector('#main .qa[data-qa="zz-r2"]')) out.push({ where: '复述页', kind: '复述页里的问答没显示', detail: '' });
      if (document.querySelector('#main .qa[data-qa="zz-check"]')) out.push({ where: '复述页', kind: '复述页里还看得到原来的回答', detail: '' });
      if (document.querySelector('#main .rt')) out.push({ where: '复述页', kind: '复述页里的回答也有复述图标', detail: '' });
      document.querySelector('#main [data-transfer="zz-r1"]').click();
      if (!document.getElementById('ask-input').value.includes('预测结果') || document.querySelector('.pending')) out.push({where:'复述页',kind:'变式题未正常填入草稿',detail:''});
      document.getElementById('ask-input').value = '';
      document.getElementById('clear-ref').click();
      const keeps = document.querySelectorAll('#main .qa[data-qa="zz-r1"] .keep');
      if (keeps.length !== 2) out.push({ where: '复述页', kind: '复述页里每张自己画的图都要能收进思维模型', detail: '有 ' + keeps.length + ' 个' });
      if (!document.querySelector('#main .keep.on[data-i="2"]') || document.querySelector('#main .keep.on[data-i="1"]')) out.push({ where: '复述页', kind: '收进思维模型的图没标对', detail: '' });
      if ([...keeps].some((k) => /\S/.test(k.textContent))) out.push({ where: '复述页', kind: '收进思维模型的按钮里有字，会混进回答的文字', detail: '' });
      const vis = (el) => !!el && el.offsetParent !== null;
      const toc = document.querySelector('#stream .toc'), inl = document.querySelector('#stream .trail.inline');
      if (vis(toc)) {
        const gos = [...toc.querySelectorAll('.toc-i')].map((x) => x.dataset.go);
        if (!toc.querySelector('.toc-i.now[data-go="zz-rt"]') || gos.indexOf('~r') < 0 || gos.indexOf('~r') > gos.indexOf('zz-rt')) out.push({ where: '目录', kind: '复述页没挂在「复述」下面，或没标出这一页', detail: gos.join() });
      }
      if (vis(inl)) {
        const li = inl.querySelectorAll('li');
        if (li.length !== 3 || !li[2].classList.contains('now') || !li[1].querySelector('[data-go="~r"]')) out.push({ where: '复述页', kind: '「这一页是怎么来的」不是 开头 → 复述 → 这一页', detail: inl.textContent });
      }
      checkStream('复述页');
      document.querySelector('#main .keep[data-i="1"]').click();
    },
    () => {
      const k = document.querySelector('#main .keep[data-i="1"]');
      if (!k || !k.classList.contains('on')) { out.push({ where: '复述页', kind: '点「收进思维模型」没收进', detail: '' }); return; }
      if (k.dataset.tip !== '已收进思维模型') out.push({ where: '复述页', kind: '收进以后提示没变', detail: k.dataset.tip || '' });
      k.click();
      if (document.querySelector('#main .keep.on[data-i="1"]')) out.push({ where: '复述页', kind: '再点一下没取消', detail: '' });
      document.querySelector('#main [data-goqa="zz-check"]').click();
    },
    () => {
      if (document.querySelector('#main .rt-head') || !document.querySelector('#main .qa[data-qa="zz-check"]')) { out.push({ where: '复述页', kind: '点「看原回答」没回到原来的白框', detail: '' }); return; }
      const f = document.querySelector('#main .flash');
      if (!f || !f.closest('.qa[data-qa="zz-check"]')) out.push({ where: '复述页', kind: '回到原来的白框，没闪一下', detail: '' });
      document.getElementById('btn-retells').click();
    },
    () => {
      // 复述合集：这个项目所有的复述，一次一张卡片；这一页上没有输入框
      if (!document.querySelector('#main .rt-list .rt-card[data-go="zz-rt"]')) out.push({ where: '复述合集', kind: '合集里没有这次复述', detail: '' });
      if (!document.getElementById('ask-form').hidden) out.push({ where: '复述合集', kind: '合集页上还有输入框', detail: '' });
      if (!document.getElementById('btn-retells').classList.contains('on')) out.push({ where: '复述合集', kind: '在合集页上，顶栏的「复述」没标出来', detail: '' });
      checkStream('复述合集');
      const c = document.querySelector('.rt-card[data-go="zz-rt"]');
      if (c) c.click();
    },
    () => {
      if (!document.querySelector('#main .rt-head')) out.push({ where: '复述合集', kind: '点一张卡片没打开那页复述', detail: '' });
      if (document.getElementById('ask-form').hidden) out.push({ where: '复述页', kind: '复述页没有输入框', detail: '' });
      document.getElementById('btn-map').click();
      const search=document.getElementById('map-query');
      search.value='备注里的第一个问题';
      search.dispatchEvent(new Event('input'));
      document.querySelector('#map-scroll .map-question[data-qa="zz-n1"]').click();
    },
    () => {
      // 没复述过的回答：点图标，开一页新的复述，还没有问答，输入框请他用自己的话讲
      const ic = document.querySelector('#main .qa[data-qa="zz-n1"] .rt');
      if (!ic) { out.push({ where: '复述', kind: '备注页里的回答没有复述图标', detail: '' }); return; }
      if (ic.classList.contains('on')) out.push({ where: '复述', kind: '没复述过的回答，图标显示成复述过了', detail: '' });
      ic.click();
    },
    () => {
      const head = document.querySelector('#main .rt-head');
      if (!head) { out.push({ where: '新复述', kind: '点没复述过的回答上的图标，没开一页新的复述', detail: '' }); return; }
      if (document.querySelector('#main .qa')) out.push({ where: '新复述', kind: '新开的复述页里不该有问答', detail: '' });
      if (!head.querySelector('[data-goqa="zz-n1"]')) out.push({ where: '新复述', kind: '新开的复述页没连回原来的回答', detail: '' });
      if (document.getElementById('ask-form').hidden || document.getElementById('ask-input').placeholder !== '假设我刚入门，你会怎么讲？') out.push({ where: '新复述', kind: '新开的复述页，输入框不对', detail: document.getElementById('ask-input').placeholder });
      document.getElementById('main').click();
    },
    () => {
      if (!document.querySelector('#main .rt-head')) { out.push({ where: '新复述', kind: '在新开的复述页里点一下空白，这一页就没了', detail: '' }); return; }
      document.getElementById('btn-back').click();
    },
    () => {
      if (document.querySelector('#main .rt-head') || !document.querySelector('#main .qa[data-qa="zz-n1"]')) out.push({ where: '新复述', kind: '从新开的复述页「返回」，没回到原来那页', detail: '' });
      const ic = document.querySelector('#main .qa[data-qa="zz-n1"] .rt');
      if (ic && ic.classList.contains('on')) out.push({ where: '新复述', kind: '一句没说就走了，图标却显示成复述过了', detail: '' });
      history.forward();
    },
    () => {
      if (!document.querySelector('#main .rt-head [data-goqa="zz-n1"]')) out.push({ where: '新复述', kind: '「返回」后再前进，那页新开的复述没回来', detail: '' });
      document.querySelector('#crumbs .crumb').click();
    },
    () => {
      // 删除备注：侧栏卡片上平时不露「删除」；点一下只变成「确定删除」，下面还挂着备注就说一共几条；点别处恢复
      const card = document.querySelector('#rail .card[data-t="zz-t1"]');
      const d = card && card.querySelector('[data-del="zz-t1"]');
      if (!d) { out.push({ where: '删除备注', kind: '侧栏卡片上没有「删除」', detail: '' }); return; }
      if (!card.classList.contains('on') && getComputedStyle(d).visibility !== 'hidden') out.push({ where: '删除备注', kind: '没点开的卡片上「删除」一直露着', detail: '' });
      d.click();
      const a = document.querySelector('#rail [data-del="zz-t1"]');
      if (!document.querySelector('#rail .card[data-t="zz-t1"]')) out.push({ where: '删除备注', kind: '点一下「删除」就删了，没让确定', detail: '' });
      if (!a || !a.classList.contains('arm') || a.textContent !== '连下面 1 条备注一起删' || getComputedStyle(a).visibility === 'hidden') out.push({ where: '删除备注', kind: '点一下「删除」，没变成「确定删除」，或没说下面还挂着几条备注', detail: a ? a.textContent : '' });
      document.getElementById('main').click();
      const b = document.querySelector('#rail [data-del="zz-t1"]');
      if (!b || b.classList.contains('arm') || b.textContent !== '删除') out.push({ where: '删除备注', kind: '点到别处，「确定删除」没恢复', detail: b ? b.textContent : '' });
      openTestBranch('zz-t1');openTestBranch('zz-t2');
    },
    () => {
      // 备注页顶上也能删：点两下，删完回到它出自的那一页
      const d = document.querySelector('#main .thread-head [data-del="zz-t2"]');
      if (!d) { out.push({ where: '删除备注', kind: '备注页顶上没有「删除」', detail: '' }); return; }
      d.click();
      const a = document.querySelector('#main .thread-head [data-del="zz-t2"]');
      if (!a || a.textContent !== '确定删除') out.push({ where: '删除备注', kind: '备注页顶上点一下「删除」，没变成「确定删除」', detail: a ? a.textContent : '' });
      if (a) a.click();
    },
    () => {
      if (document.querySelector('#main .qa[data-qa="zz-n3"]') || !document.querySelector('#main .qa[data-qa="zz-n1"]')) out.push({ where: '删除备注', kind: '在备注页上删掉它，没回到它出自的那一页', detail: '' });
      if (document.querySelector('#rail .card[data-t="zz-t2"], #stream .toc .toc-i[data-go="zz-t2"], #main .cm[data-t="zz-t2"]')) out.push({ where: '删除备注', kind: '删掉的备注还在侧栏、目录或原文的划线里', detail: '' });
      document.querySelector('#crumbs .crumb').click();
    },
    () => {
      const d = document.querySelector('#rail [data-del="zz-t1"]');
      if (!d) { out.push({ where: '删除备注', kind: '开头那一页的卡片上没有「删除」', detail: '' }); return; }
      d.click();
      document.querySelector('#rail [data-del="zz-t1"]').click();
      if (document.querySelector('#rail .card[data-t="zz-t1"], #stream .toc .toc-i[data-go="zz-t1"], #main .cm[data-t="zz-t1"]')) out.push({ where: '删除备注', kind: '点两下「删除」，卡片、目录里的那一页或原文的划线还在', detail: '' });
      if (!document.querySelector('#main .qa[data-qa="zz-check"]')) out.push({ where: '删除备注', kind: '删了备注，原来的回答也不见了', detail: '' });
      checkStream('删除备注以后');
    },
    () => {
      // 懂没懂：回答白框下面三个按钮，点「没懂」记在这个问答上、按钮亮起来，再点一下取消；按钮在白框外面，字不混进回答的文字
      const sel = '#main .qa[data-qa="zz-check"] > .got';
      const g = document.querySelector(sel);
      if (!g || g.querySelectorAll('[data-got]').length !== 3) { out.push({ where: '懂没懂', kind: '回答下面没有「懂了 / 半懂 / 没懂」', detail: '' }); return; }
      if (/懂了|半懂|没懂/.test(sample().textContent)) out.push({ where: '懂没懂', kind: '按钮的字混进了回答的文字', detail: '' });
      g.querySelector('[data-got="no"]').click();
      const on = document.querySelector(sel + ' [data-got].on');
      if (!on || on.dataset.got !== 'no' || !document.querySelector(sel).classList.contains('on')) out.push({ where: '懂没懂', kind: '点了「没懂」，按钮没亮', detail: '' });
      document.querySelector(sel + ' [data-got="no"]').click();
      if (document.querySelector(sel + ' [data-got].on')) out.push({ where: '懂没懂', kind: '再点一下「没懂」，没有取消', detail: '' });
      checkStream('点过懂没懂以后');
    },
  ];
  let i = 0;
  function next() {
    if (i === steps.length) {
      for (const e of window.__VL_ERRORS) out.push({ where: '-', kind: '脚本报错', detail: e });
      const pre = document.createElement('pre');
      pre.id = 'vl-check';
      pre.textContent = JSON.stringify(out);
      document.body.appendChild(pre);
      return;
    }
    try { steps[i++](); } catch (e) { out.push({ where: '-', kind: '检查脚本出错', detail: String(e) }); }
    setTimeout(next, 400);
  }
  setTimeout(next, 2500);
})();
</script>`;

// 检查一项约 0.4 秒（页面里的计时），加上开头等 2.5 秒；虚拟时间给 30 秒，项目再多几项也够（44 项约 20 秒）
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vl-check-'));
const file = path.join(tmp, 'index.html');
// 用函数给出要填的内容：直接给字符串的话，问答里公式的 $$、$` 会被 replace 当成特殊记号
fs.writeFileSync(file, pageHtml.replace('<div class="app"', () => probe + '\n<div class="app"').replace(/<\/html>\s*$/, () => runner + '\n</html>\n'));

let total = 0;
// 用虚拟目录验证搜索不会换图，打开文件夹也不会让插画盖住列表。
const homeFile=path.join(tmp,'home.html');
const home=renderHome({topics:[
  {slug:'one',title:'控制',count:1,illustration:'robotics'},
  {slug:'two',title:'测向',count:1,illustration:'doa'}
]}, {files:true,label:'离线检查'});
fs.writeFileSync(homeFile,home.replace('<title>',()=>'<base href="'+pathToFileURL(APP_ROOT+'/').href+'"><title>')
  .replaceAll('"/_vendor/', '"vendor/').replace('</html>',`
<script>
window.addEventListener('load',async ()=>{
  const art=document.getElementById('topic-art');
  if(!art || art.hidden || !art.naturalWidth || art.tabIndex>=0 || art.closest('a') || art.alt) return;
  const src=art.src;
  if(!src.startsWith('data:image/svg+xml;')) return;
  const svg=decodeURIComponent(src.split(',')[1]);
  if(!svg.includes('viewBox="0 0 360 220"') || !svg.includes('<path ') || svg.includes('<text')) return;
  const input=document.getElementById('search');
  input.value='测向'; input.dispatchEvent(new Event('input'));
  if(art.src!==src) return;
  document.body.dataset.wcArt='pass';
  await document.fonts.ready;
  const before=art.getBoundingClientRect();
  const longName='Project_with_a_long_name_'.repeat(4);
  const dirs=[longName,...Array.from({length:40},(_,i)=>'Project '+i)];
  window.fetch=async ()=>({json:()=>({dir:'/demo/'+longName,dirs,proj:[longName]})});
  document.getElementById('pick').click();
  await new Promise(resolve=>setTimeout(resolve,0));
  const panel=document.getElementById('picker');
  const row=panel.querySelector('[data-cd]');
  const badge=row?.querySelector('em');
  if(panel.hidden || !badge || row.title!==longName || !before.width) return;
  const after=art.getBoundingClientRect();
  if(after.bottom>panel.getBoundingClientRect().top) return;
  if((innerWidth>680)!==(after.width>0)) return;
  if(after.width && Math.abs(after.top-before.top)>1) return;
  if(row.scrollWidth>row.clientWidth+1 || badge.getBoundingClientRect().right>row.getBoundingClientRect().right) return;
  panel.querySelector('[data-pick]').click();
  const remove=document.querySelector('[data-fdel]');
  if(!panel.hidden || !art.getBoundingClientRect().width || !remove ||
     remove.getBoundingClientRect().right>document.getElementById('att').getBoundingClientRect().right) return;
  remove.click();
  if(document.getElementById('att').hidden) document.body.dataset.wcFolders='pass';
});
</script></html>`));
for(const size of ['1200,753','390,844']) {
  try {
    const result=execFileSync(chrome,['--headless=new','--disable-gpu','--no-first-run',`--window-size=${size}`,'--virtual-time-budget=2000','--dump-dom',pathToFileURL(homeFile).href],
      {encoding:'utf8',stdio:['ignore','pipe','ignore'],timeout:30000});
    if(!result.includes('data-wc-art="pass"')) { console.error(`首页（${size}）插画加载失败或被搜索改变。`); total++; }
    else if(!result.includes('data-wc-folders="pass"')) { console.error(`首页（${size}）插画遮挡文件夹或长目录名挤出控件。`); total++; }
  } catch { console.error(`首页（${size}）配图检查：Chrome 没跑完。`); total++; }
}
for (const [label, size] of [['宽屏', '1500,900'], ['带插问', '1366,850'], ['中等窗口', '1143,1000'], ['桌面最窄', '760,840'], ['大屏', '2048,1100'], ['手机', '390,844']]) {
  let dom = '';
  try {
    dom = execFileSync(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', `--window-size=${size}`, '--virtual-time-budget=30000', '--dump-dom', 'file://' + file],
      { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'], timeout: 120000 });
  } catch (e) {
    console.error(`${label}：Chrome 没跑完（${e.message.split('\n')[0]}）`);
    total++;
    continue;
  }
  const m = dom.match(/<pre id="vl-check">([\s\S]*?)<\/pre>/);
  if (!m) { console.error(`${label}：没拿到检查结果，页面可能没加载完。`); total++; continue; }
  const issues = JSON.parse(m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
  const seen = new Set();
  const uniq = issues.filter((x) => { const k = x.where + x.kind + x.detail; if (seen.has(k)) return false; seen.add(k); return true; });
  if (!uniq.length) { console.log(`${label}（${size.replace(',', '×')}）：没问题。自己画的图和现成格式都画出来了，边讲边画的图话在图里、翻过去变淡；下一步、回看、重看和追问都可用，函数图能拖、拖了文字不变；备注对齐、能点开、单击能展开成整页、能标颜色；左边的目录可以分别定位页面和题目、备注页缩进、不贴正文；目录在左，插问在右，大窗口里跟着放大；能标记、能取消标记、问题里也能标记、能加新备注；学习地图能定位、查找、进出支线和跳到标记；「返回」能一步步退回去，往上走不多记步，直接打开的备注页一层层往上，退到头带人出项目；复述图标、复述页、收进思维模型、复述合集、新开复述都对；备注能删，点两下才删，连同下面挂着的一起删；回答下面能评懂没懂，点了亮、再点取消。`); continue; }
  total += uniq.length;
  console.log(`${label}（${size.replace(',', '×')}）：${uniq.length} 处问题`);
  for (const x of uniq) console.log(`- [${x.where}] ${x.kind}${x.detail ? '：' + x.detail : ''}`);
}
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(total ? 1 : 0);
