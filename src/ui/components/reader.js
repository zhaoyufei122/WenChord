(function () {
  'use strict';

  function el(tag, cls = '', text = '') {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }
  function button(title, action, cls = 'plain') {
    const node = el('button', cls, title);
    node.type = 'button';
    node.onclick = action;
    return node;
  }
  function math(value, wide = false) {
    const node = el('span', wide ? 'equation' : 'inline-math');
    try {
      katex.render(String(value), node, {
        throwOnError: false,
        displayMode: wide,
        trust: false,
        maxExpand: 240,
        maxSize: 10,
        strict: 'ignore'
      });
    } catch {
      node.textContent = value;
    }
    return node;
  }
  const prose = value => {
    const div = el('div', 'writing');
    try {
      const marks = [];
      const clean = String(value || '').replace(/\$\$([\s\S]*?)\$\$|\\\[([\s\S]*?)\\\]|\\\((.+?)\\\)|\$([^$\n]+?)\$/g, (all, a, b, c, d) => {
        const i = marks.push(math(a || b || c || d, !!(a || b))) - 1;
        return '⟪M' + i + '⟫';
      });
      const html = marked.parse(clean, {
        breaks: true
      });
      div.innerHTML = DOMPurify.sanitize(html, {
        ALLOWED_TAGS: ['p', 'em', 'i', 'strong', 'table', 'thead', 'tbody', 'th', 'td', 'tr', 'ul', 'ol', 'li', 'blockquote', 'code', 'pre', 'br', 'h1', 'h2', 'h3', 'h4', 'hr', 'sup', 'sub', 'del', 'a'],
        ALLOWED_ATTR: ['href'],
        ALLOW_DATA_ATTR: false
      });
      for (const a of div.querySelectorAll('a')) {
        if (!/^https?:\/\//i.test(a.getAttribute('href') || '')) {
          a.removeAttribute('href');
          continue;
        }
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }
      const scan = document.createTreeWalker(div, NodeFilter.SHOW_TEXT),
        nodes = [];
      while (scan.nextNode()) nodes.push(scan.currentNode);
      for (const text of nodes) {
        if (!text.nodeValue.includes('⟪M')) continue;
        const parts = text.nodeValue.split(/(⟪M\d+⟫)/).map(s => /^⟪M\d+⟫$/.test(s) ? marks[Number(s.slice(2, -1))]?.cloneNode(true) || s : s);
        text.replaceWith(...parts);
      }
    } catch {
      div.textContent = String(value || '');
    }
    return div;
  };
  function artwork(svg) {
    const box = el('div', 'drawing');
    const clean = DOMPurify.sanitize(String(svg), {
      RETURN_DOM_FRAGMENT: true,
      USE_PROFILES: {
        svg: true
      },
      FORBID_TAGS: ['script', 'a', 'style', 'foreignObject', 'image', 'use', 'animate', 'set', 'animateTransform'],
      FORBID_ATTR: ['style', 'href', 'xlink:href', 'tabindex', 'class', 'name'],
      ALLOW_DATA_ATTR: false,
      ADD_ATTR: ['data-step', 'data-say']
    });
    const canvas = clean.querySelector('svg');
    if (!(canvas instanceof SVGSVGElement)) throw new Error('缺少图形');
    const prefix = 'drawing-' + crypto.randomUUID() + '-';
    for (const node of [canvas, ...canvas.querySelectorAll('*')]) {
      for (const attr of [...node.attributes]) {
        if (attr.name === 'id') node.setAttribute('id', prefix + attr.value);
        if (/url\s*\(/i.test(attr.value)) {
          if (/^url\(#[\w.-]+\)$/.test(attr.value)) node.setAttribute(attr.name, attr.value.replace('#', '#' + prefix));else node.removeAttributeNode(attr);
        }
      }
    }
    canvas.removeAttribute('width');
    canvas.removeAttribute('height');
    box.append(canvas);
    return box;
  }
  function walk(root, block, key, ctx) {
    const rows = block.lines || block.steps || [];
    if (!rows.length) return;
    let cursor = Math.max(0, Math.min(rows.length - 1, ctx.steps.get(key) || 0));
    const scene = block.svg ? artwork(block.svg) : null;
    if (scene) root.append(scene);
    if (block.given) root.append(prose(block.given.map(g => '$' + g.sym + '=' + g.value + '$ ' + (g.means || '')).join('　')));
    const visible = el('div', 'sequence');
    const count = el('output', 'step-number');
    const previous = button('上一步', () => show(cursor - 1));
    const next = button('下一步', () => show(cursor === rows.length - 1 ? 0 : cursor + 1), 'primary');
    const controls = el('div', 'step-controls');
    const range = el('input');
    range.type = 'range';
    range.min = 1;
    range.max = rows.length;
    range.setAttribute('aria-label', '阅读进度');
    range.oninput = () => show(+range.value - 1);
    controls.append(previous, range, count, next);
    function show(n) {
      cursor = n;
      ctx.steps.set(key, n);
      previous.disabled = n === 0;
      count.textContent = n + 1 + ' / ' + rows.length;
      range.value = n + 1;
      next.textContent = n === rows.length - 1 ? '重看' : '下一步';
      visible.replaceChildren();
      rows.slice(0, n + 1).forEach((step, i) => {
        const row = el('section', i === n ? 'step active' : 'step');
        const words = typeof step === 'string' ? step : step.md || step.say || step.text || step.caption;
        const quote = [step.title, step.tex, words].filter(Boolean).join(' ');
        const ask = button('?', () => ctx.quote(quote), 'why');
        ask.title = '追问这一步';
        ask.setAttribute('aria-label', '追问第 ' + (i + 1) + ' 步');
        row.append(ask);
        if (step.title) row.append(el('b', '', step.title));
        if (step.tex) row.append(math(step.tex, true));
        if (words) row.append(prose(words));
        if (step.svg) row.append(artwork(step.svg));
        visible.append(row);
      });
      if (scene) {
        for (const shape of scene.querySelectorAll('[data-step],[data-say]')) {
          const start = shape.getAttribute('data-step') || shape.getAttribute('data-say');
          const [low, high] = start.split('-').map(Number);
          shape.style.display = n + 1 < low || high && n + 1 > high ? 'none' : '';
          shape.style.opacity = shape.hasAttribute('data-say') && low < n + 1 ? '.35' : '1';
        }
      }
    }
    root.append(visible);
    if (rows.length > 1) root.append(controls);
    show(cursor);
  }
  function grid(root, rows) {
    const t = el('table');
    for (const data of rows) {
      const line = t.insertRow();
      for (const value of data) line.insertCell().append(prose(value));
    }
    root.append(t);
  }
  function render(block, key, ctx) {
    const root = el('section', 'visual');
    try {
      if (block?.t === 'text' || typeof block === 'string') return prose(block.md ?? block);
      if (block.title) root.append(el('h3', '', block.title));
      switch (block.kind) {
        case 'calc':
        case 'steps':
          walk(root, block, key, ctx);
          break;
        case 'formula':
          root.append(math(block.tex, true));
          for (const part of block.parts || []) root.append(prose('$' + part.sym + '$　' + part.means));
          if (block.read) root.append(prose(block.read));
          break;
        case 'plot':
          WenGraph.draw(block, root);
          break;
        case 'course':
          root.append(el('b', '', '学习路线'));
          block.items.forEach((name, i) => root.append(button(i + 1 + '  ' + name, () => ctx.lesson(name), 'lesson-link')));
          break;
        case 'check':
          root.append(el('b', '', '换个条件试试'), prose(block.md));
          break;
        case 'pairs':
          grid(root, block.pairs);
          break;
        case 'compare':
          grid(root, [['', ...block.items.map(i => i.name)], ...block.rows.map(r => [r.aspect, ...r.values])]);
          if (block.bottom) root.append(prose(block.bottom));
          break;
        case 'instance':
          if (block.code) root.append(el('pre', '', block.code));
          if (block.rows) grid(root, block.rows.map(r => [r.label, r.value]));
          for (const m of block.marks || []) root.append(prose('第 ' + m.line + ' 行　' + m.note));
          break;
        default:
          if (block.svg) root.append(artwork(block.svg));else if (block.md) root.append(prose(block.md));else {
            const values = block.items || block.nodes || block.layers || block.events || [];
            for (const item of values) root.append(prose([item.when, item.name || item.title || item.label, item.text || item.desc || item.say].filter(Boolean).join(' · ')));
            if (!values.length) root.append(prose(block.alt || block.text || '这段内容可在原始记录中查看。'));
          }
      }
      if (block.note) root.append(prose(block.note));
    } catch {
      root.append(el('p', 'render-warning', block?.alt || '图解无法显示，已保留原始内容。'));
    }
    return root;
  }
  globalThis.WenReader = {
    render,
    el,
    prose,
    button
  };
})();
