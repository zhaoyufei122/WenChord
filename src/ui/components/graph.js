// 数学表达式只解析数字、已知运算符和指定变量。不会把模型输出当作脚本运行。
(function () {
  'use strict';

  const functions = new Map(['sin', 'cos', 'tan', 'exp', 'sqrt', 'abs', 'log', 'log10', 'floor', 'ceil', 'acos', 'asin', 'atan', 'round'].map(n => [n, Math[n]]));
  functions.set('ln', Math.log);
  functions.set('sigmoid', x => 1 / (1 + Math.exp(-x)));
  functions.set('tanh', Math.tanh);
  const binary = new Map([['min', Math.min], ['max', Math.max], ['pow', Math.pow]]);
  const precedence = new Map([['+', 1], ['-', 1], ['*', 2], ['/', 2], ['^', 4]]);
  const op = new Map([['+', (a, b) => a + b], ['-', (a, b) => a - b], ['*', (a, b) => a * b], ['/', (a, b) => a / b], ['^', Math.pow]]);
  function compile(value) {
    const source = String(value ?? '').replaceAll('**', '^').replaceAll('−', '-');
    const invalid = () => {
      throw new Error('无法解析这个函数');
    };
    if (!source.length || source.length > 400) invalid();
    const symbols = source.match(/\d*\.?\d+(?:[eE][+-]?\d+)?|[a-zA-Z_]\w*|[^\s]/g) || [];
    let cursor = 0;
    function group() {
      if (symbols[cursor++] !== '(') invalid();
      const fn = expression(0);
      if (symbols[cursor++] !== ')') invalid();
      return fn;
    }
    function atom() {
      const key = symbols[cursor];
      if (key === '(') return group();
      cursor++;
      if (key === '-' || key === '+') {
        const following = expression(3);
        return values => following(values) * (key === '-' ? -1 : 1);
      }
      if (key === 'pi' || key === 'π') return () => Math.PI;
      if (key === 'e') return () => Math.E;
      if (Number.isFinite(Number(key))) return () => Number(key);
      if (binary.has(key)) {
        if (symbols[cursor++] !== '(') invalid();
        const left = expression(0);
        if (symbols[cursor++] !== ',') invalid();
        const right = expression(0);
        if (symbols[cursor++] !== ')') invalid();
        return values => binary.get(key)(left(values), right(values));
      }
      if (functions.has(key)) {
        const arg = group();
        return values => functions.get(key)(arg(values));
      }
      if (!key || !/^[a-zA-Z_]\w*$/.test(key)) invalid();
      return values => Object.hasOwn(values, key) ? Number(values[key]) : NaN;
    }
    function expression(min) {
      let left = atom();
      while (precedence.has(symbols[cursor]) && precedence.get(symbols[cursor]) >= min) {
        const sign = symbols[cursor++],
          a = left,
          fn = op.get(sign);
        const b = expression(precedence.get(sign) + (sign === '^' ? 0 : 1));
        left = values => fn(a(values), b(values));
      }
      return left;
    }
    const fn = expression(0);
    if (cursor !== symbols.length) invalid();
    return fn;
  }
  const finite = (n, fallback) => Number.isFinite(+n) ? +n : fallback;
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(n, lo));
  const format = n => Number.isFinite(n) ? String(+n.toFixed(3)) : '—';
  function draw(block, root) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 540 240');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', block.alt || block.title || '函数图');
    const controls = document.createElement('div'),
      info = document.createElement('div');
    controls.className = 'sliders';
    info.className = 'readings';
    const vars = Object.create(null);
    const curves = (block.curves || []).slice(0, 8).map(curve => compile(curve.f));
    const colors = ['var(--accent)', 'var(--ok)', '#dc761d', '#925ed3'];
    const evalAt = (expr, x) => compile(expr)({
      ...vars,
      x
    });
    const xmin = finite(block.x?.min, -4),
      xmax = finite(block.x?.max, 4);
    if (!curves.length || xmax <= xmin) throw new Error('缺少横轴范围');
    const X = x => 38 + 482 * (x - xmin) / (xmax - xmin);
    function plot() {
      const rows = curves.map(f => Array.from({
        length: 241
      }, (_, i) => {
        const x = xmin + (xmax - xmin) * i / 240;
        return [x, f({
          ...vars,
          x
        })];
      }));
      const yrange = rows.flat().map(p => p[1]).filter(Number.isFinite);
      const ymin = finite(block.y?.min, Math.min(0, ...yrange) - 0.5);
      const ymax = finite(block.y?.max, Math.max(0, ...yrange) + 0.5);
      const Y = y => 210 - 186 * (y - ymin) / (ymax - ymin || 1);
      let content = '';
      for (let i = 0; i <= 4; i++) {
        const y = ymin + (ymax - ymin) * i / 4;
        content += '<path d="M38 ' + Y(y) + 'h482" stroke="var(--rule)"/><text x="32" y="' + (Y(y) + 4) + '" text-anchor="end">' + format(y) + '</text>';
        const x = xmin + (xmax - xmin) * i / 4;
        content += '<text x="' + X(x) + '" y="230" text-anchor="middle">' + format(x) + '</text>';
      }
      const xy = (x, y) => X(x) + ',' + Y(y);
      for (const [i, row] of rows.entries()) {
        let d = '',
          move = true;
        for (const [x, y] of row) {
          if (!Number.isFinite(y) || Y(y) < 0 || Y(y) > 216) {
            move = true;
            continue;
          }
          d += (move ? 'M' : 'L') + xy(x, y);
          move = false;
        }
        content += '<path d="' + d + '" stroke="' + colors[i % 4] + '" stroke-width="2.5" fill="none"/>';
      }
      for (const h of block.hlines || []) content += '<path d="M38 ' + Y(evalAt(h.y)) + 'h482" stroke="var(--ink-3)" stroke-dasharray="4 5"/>';
      for (const v of block.vlines || []) content += '<path d="M' + X(evalAt(v.x)) + ' 24v186" stroke="var(--ink-3)" stroke-dasharray="4 5"/>';
      for (const t of block.tangents || []) {
        const x = evalAt(t.at),
          f = z => curves[0]({
            ...vars,
            x: z
          }),
          e = (xmax - xmin) * .00001;
        const m = (f(x + e) - f(x - e)) / (2 * e),
          half = (xmax - xmin) / 7;
        if (Number.isFinite(m)) content += '<path d="M' + xy(x - half, f(x) - half * m) + 'L' + xy(x + half, f(x) + half * m) + '" stroke="var(--warn)" stroke-dasharray="6 4"/>';
      }
      for (const a of block.arrows || []) {
        const [x1, y1] = [X(evalAt(a.from[0])), Y(evalAt(a.from[1]))],
          [x2, y2] = [X(evalAt(a.to[0])), Y(evalAt(a.to[1]))];
        const angle = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI;
        if (Number.isFinite(angle)) content += '<path stroke="var(--ok)" stroke-width="2" d="M' + x1 + ' ' + y1 + 'L' + x2 + ' ' + y2 + '"/><path fill="var(--ok)" transform="translate(' + x2 + ' ' + y2 + ') rotate(' + angle + ')" d="M0 0l-9 -4v8Z"/>';
      }
      for (const point of block.points || []) {
        const x = evalAt(point.x),
          f = curves[point.on] || curves[0];
        const y = point.y === undefined ? f({
          ...vars,
          x
        }) : evalAt(point.y, x);
        if (Number.isFinite(x) && Number.isFinite(y)) content += '<circle cx="' + X(x) + '" cy="' + Y(y) + '" r="5" fill="#ee8c2c" stroke="var(--sheet)" stroke-width="2"/>';
      }
      svg.innerHTML = '<g fill="var(--ink-3)" font-size="11">' + content + '</g>';
      info.textContent = (block.readouts || []).map(r => r.label + '  ' + format(evalAt(r.f))).join('     ');
    }
    for (const p of (block.params || []).slice(0, 6)) {
      const label = document.createElement('label'),
        range = document.createElement('input'),
        value = document.createElement('output');
      range.type = 'range';
      range.min = finite(p.min, 0);
      range.max = finite(p.max, 1);
      range.step = finite(p.step, .01);
      range.value = clamp(finite(p.value, 0), +range.min, +range.max);
      const read = () => {
        vars[p.name] = +range.value;
        value.textContent = format(+range.value);
      };
      read();
      range.oninput = () => {
        read();
        plot();
      };
      label.append(String(p.label || p.name), range, value);
      controls.append(label);
    }
    root.append(svg, controls, info);
    plot();
  }
  globalThis.WenGraph = {
    compile,
    draw
  };
})();
