(function () {
  'use strict';

  const {
    el,
    button,
    render,
    prose
  } = WenReader;
  const root = document.getElementById('desk'),
    dialog = document.getElementById('sheet');
  const data = JSON.parse(document.getElementById('bootstrap').textContent);
  const chooser = document.querySelector('.wc-model');
  const demo = data.samples !== null;
  const status = document.getElementById('toast');
  const steps = new Map(),
    drafts = new Map(),
    viewed = new Set(),
    cardsCache = new Map();
  const labels = {
    learn: '提问',
    aside: '追问',
    teach: '复述',
    practice: '练习',
    outline: '规划'
  };
  let catalog = [],
    tasks = [],
    page = 0,
    latest,
    snackTimer,
    busy = false,
    postponed = false;
  const pendingLinks = new Map();
  dialog.addEventListener('close', () => {
    if (postponed) {
      postponed = false;
      mount(true);
    }
  });
  const saved = {
    get(key) {
      try {
        return localStorage.getItem('wc-' + key);
      } catch {
        return null;
      }
    },
    put(key, value) {
      try {
        localStorage.setItem('wc-' + key, value);
      } catch {}
    }
  };
  function tell(text) {
    clearTimeout(snackTimer);
    status.textContent = text;
    status.hidden = false;
    snackTimer = setTimeout(() => status.hidden = true, 4200);
  }
  function modal(title) {
    const head = el('header', 'sheet-title');
    const close = button('×', () => dialog.close(), 'close');
    close.setAttribute('aria-label', '关闭');
    head.append(el('h2', '', title), close);
    const body = el('section', 'sheet-contents');
    dialog.replaceChildren(head, body);
    if (!dialog.open) dialog.showModal();
    return body;
  }
  const report = e => tell(e.message || '操作失败');
  async function api(path, body) {
    if (demo) throw new Error('离线示例不连接 AI。请在桌面版中提问。');
    const request = body ? {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    } : {};
    const response = await fetch('/api/' + path, request);
    const value = await response.json();
    if (!response.ok) throw new Error(value.message || '操作没有完成');
    return value;
  }
  async function getBook(id) {
    if (demo) return data.samples.find(item => item.id === id);
    return api('book/' + encodeURIComponent(id));
  }
  async function updateBook(book, patch) {
    if (demo) {
      if (patch.card) Object.assign(book.cards.find(c => c.id === patch.card), patch);else Object.assign(book, patch);
      return book;
    }
    return api('edit', {
      id: book.id,
      ...patch
    });
  }
  function link(text, url, cls = '') {
    const a = el('a', cls, text);
    a.href = url;
    return a;
  }
  const href = (id, card) => '#/book/' + id + (card ? '/' + card : '');
  function go(url) {
    if (location.hash === url) mount();else location.hash = url;
  }
  function search(placeholder) {
    const field = el('input', 'search');
    field.type = 'search';
    field.placeholder = placeholder;
    field.setAttribute('aria-label', placeholder);
    return field;
  }
  function draft(id) {
    if (!drafts.has(id)) drafts.set(id, {
      question: '',
      mode: 'learn',
      files: [],
      quote: '',
      parent: null
    });
    return drafts.get(id);
  }
  function crumb(card, book) {
    const index = new Map(book.cards.map(c => [c.id, c])),
      chain = [],
      visited = new Set();
    while (card && !visited.has(card.id)) {
      visited.add(card.id);
      chain.unshift(card);
      card = index.get(card.parent);
    }
    return chain;
  }
  function stamp(date) {
    const d = new Date(date);
    if (!Number.isFinite(+d)) return '';
    return new Intl.DateTimeFormat('zh-CN', {
      month: 'short',
      day: 'numeric'
    }).format(d);
  }
  function compose(book, initial) {
    const key = book?.id || 'home';
    const state = draft(key);
    const holder = el('div', 'composer');
    const text = el('textarea');
    text.rows = 2;
    text.maxLength = 8000;
    text.value = state.question;
    text.placeholder = book ? '从这里继续问…' : '说说你的理解，或贴一张看不懂的图…';
    const preview = el('div', 'attachments'),
      reference = el('div', 'reference');
    const files = WenMaterials(state, refresh, modal, tell);
    const actions = el('div', 'tools');
    const send = button('↑', submit, 'send');
    send.title = '发送';
    send.setAttribute('aria-label', '发送问题');
    const sourceFlag = el('input');
    sourceFlag.type = 'checkbox';
    sourceFlag.title = '本轮向所选模型发送最多 12 份项目资料，每份最多 3,200 个字符';
    sourceFlag.checked = !!state.useSources;
    sourceFlag.onchange = () => state.useSources = sourceFlag.checked;
    function fit() {
      text.style.height = 'auto';
      text.style.height = Math.max(book ? 44 : 66, Math.min(165, text.scrollHeight)) + 'px';
    }
    text.oninput = () => {
      state.question = text.value;
      fit();
    };
    text.onkeydown = e => {
      if (e.key === 'Enter' && !e.isComposing && !e.shiftKey) {
        e.preventDefault();
        submit();
      }
    };
    text.onpaste = e => {
      const list = [...e.clipboardData.files].filter(f => f.type.startsWith('image/'));
      if (list.length) {
        e.preventDefault();
        files.addImages(list).catch(report);
      }
    };
    function refresh() {
      preview.replaceChildren(files.overview());
      reference.replaceChildren();
      const parent = book?.cards.find(c => c.id === state.parent);
      if (state.mode !== 'learn' || parent) {
        const clear = button('×', () => setMode('learn'), 'clear');
        clear.setAttribute('aria-label', '取消引用');
        reference.append(el('b', '', labels[state.mode]), el('span', '', state.quote || parent?.question || '从现有基础规划课程'), clear);
      }
    }
    function setMode(mode, parent = null, quote = '', value = '') {
      Object.assign(state, {
        mode,
        parent,
        quote
      });
      if (value && !text.value.trim()) {
        state.question = text.value = value;
        fit();
      }
      refresh();
      text.focus();
    }
    function openPlan() {
      const target = modal('学习起点');
      const foundation = el('textarea', 'field');
      foundation.rows = 4;
      foundation.placeholder = '例如，听过 MLP，已经忘记怎么算。';
      foundation.value = state.foundation || '';
      target.append(el('p', 'muted', '已经知道哪些内容？'), foundation, button('从这里开始', () => {
        state.foundation = foundation.value.slice(0, 500);
        dialog.close();
        setMode('outline');
      }, 'primary'));
    }
    actions.append(files.picker('image'), files.picker('file'), files.picker('directory'));
    if (!book) actions.append(button('学习起点', openPlan, 'minor'));
    if (book?.sources.length) {
      const option = el('label', 'materials-check');
      option.append(sourceFlag, '带入资料');
      actions.append(option);
    }
    actions.append(send);
    holder.append(reference, preview, text, actions);
    refresh();
    requestAnimationFrame(fit);
    if (initial) initial(setMode);
    async function submit() {
      if (send.disabled) return;
      if (demo) {
        tell('离线示例不调用模型。可以从下面的项目体验分步阅读。');
        return;
      }
      if (chooser.dataset.ready !== 'true') {
        chooser.click();
        return;
      }
      const question = state.question.trim() || (state.files.length ? '从这份资料开始，带我理解核心问题。' : '');
      if (!question) {
        text.focus();
        return;
      }
      const images = state.files.filter(f => f.url).map(f => f.url);
      const sources = state.files.filter(f => !f.url);
      const model = chooser.dataset.connection;
      const payload = {
        question,
        images,
        connection: model,
        mode: state.mode,
        quote: state.quote,
        parent: state.parent,
        useSources: sourceFlag.checked,
        sourceIds: []
      };
      let id = book?.id;
      send.disabled = true;
      text.readOnly = true;
      try {
        if (!id) {
          const created = await api('create', {
            title: question,
            goal: question,
            sources,
            foundation: state.foundation
          });
          id = created.id;
          payload.sourceIds = created.sourceIds;
        } else if (sources.length) {
          const attached = await api('materials', {
            id,
            sources
          });
          payload.sourceIds = payload.sourceIds.concat(attached.sourceIds);
        }
        if (sources.length) {
          state.files = state.files.filter(f => f.url);
        }
        const task = await api('ask', {
          id,
          ...payload
        });
        tasks.push(task);
        Object.assign(state, {
          question: '',
          parent: null,
          quote: '',
          mode: 'learn',
          files: [],
          useSources: false
        });
        text.value = '';
        sourceFlag.checked = false;
        fit();
        refresh();
        if (!book) {
          drafts.delete(key);
          go(href(id));
        } else if (sources.length) mount();else showJobs();
      } catch (e) {
        if (!book && id) {
          drafts.set(id, {
            ...state
          });
          drafts.delete(key);
          go(href(id));
        } else if (payload.sourceIds.length) mount(true);
        refresh();
        report(e);
      } finally {
        send.disabled = false;
        text.readOnly = false;
      }
    }
    return holder;
  }
  function showJobs() {
    const area = document.getElementById('ongoing');
    if (!area) return;
    area.replaceChildren();
    for (const t of pendingLinks.values()) {
      const pill = el('div', 'finished');
      const a = link('查看回答 · ' + t.question, href(t.project, t.id));
      a.onclick = () => pendingLinks.delete(t.id);
      pill.append(a, button('×', () => {
        pendingLinks.delete(t.id);
        showJobs();
      }, 'clear'));
      area.append(pill);
    }
    for (const t of tasks.filter(t => t.phase === 'pending')) {
      const pill = el('div', 'running');
      const question = link(t.label + ' · ' + t.question, href(t.project, t.parent));
      question.title = t.question;
      const stop = button('停止', () => api('cancel', {
        task: t.id
      }).then(poll).catch(report), 'minor');
      pill.append(question, stop);
      area.append(pill);
    }
  }
  async function poll() {
    if (busy || demo) return;
    busy = true;
    try {
      const updated = await api('jobs');
      let refresh = false;
      for (const task of updated) {
        if (task.phase === 'pending' || viewed.has(task.id)) continue;
        viewed.add(task.id);
        if (!tasks.some(t => t.id === task.id)) continue;
        if (task.phase === 'failed' || task.phase === 'cancelled') {
          const state = draft(task.project);
          if (!state.question) Object.assign(state, {
            question: task.question,
            parent: task.parent,
            mode: task.mode
          });
          tell(task.message || '已停止，问题已保留');
        }
        if (task.phase === 'done') pendingLinks.set(task.id, task);
        if (task.project === latest?.id || !latest) refresh = true;
      }
      tasks = updated;
      if (refresh && dialog.open) postponed = true;
      if (refresh && !dialog.open) await mount(true);else showJobs();
    } catch {/* 短暂离线时保留草稿和已显示的回答。 */} finally {
      busy = false;
    }
  }
  function home(books) {
    const result = el('div', 'land');
    const hero = el('div', 'front');
    const intro = el('section', 'intro');
    intro.append(el('h1', '', '今天想弄懂什么？'), compose());
    const recent = books.find(t => t.id === saved.get('book')) || books[0];
    const art = el('img', 'art');
    art.src = recent?.cover || data.blank;
    art.alt = '';
    hero.append(intro, art);
    const bar = el('div', 'heading'),
      query = search('搜索项目');
    bar.append(el('h2', '', '继续学习'), query);
    const list = el('div', 'projects');
    function fill() {
      const matches = books.filter(b => (b.title + ' ' + b.area + ' ' + (b.last || '')).toLowerCase().includes(query.value.toLowerCase()));
      list.replaceChildren();
      if (!matches.length) list.append(el('p', 'empty', books.length ? '没有匹配的项目' : '提一个问题，在这里留下第一条学习记录。'));
      for (const book of matches) {
        const resume = saved.get('cursor:' + book.id);
        const a = link('', href(book.id, resume || book.latest || (demo ? 'start' : null)), 'project');
        const mark = el('i', 'project-icon', book.title.slice(0, 1));
        const heading = el('div', 'project-info');
        heading.append(el('b', '', book.title), el('small', '', book.area + '  ·  ' + book.count + ' 问' + (book.branch ? ' · 最近有追问' : '')));
        const at = el('span', 'date', stamp(book.updated || book.created));
        a.append(mark, heading, at);
        list.append(a);
      }
    }
    fill();
    query.oninput = fill;
    result.append(hero, bar, list);
    return result;
  }
  function organize() {
    if (chooser.dataset.ready !== 'true') {
      chooser.click();
      return;
    }
    const panel = modal('整理分类');
    panel.append(el('p', 'muted', '只向所选 AI 提交最近 80 个项目的标题和分类。确认后才会更改分类。'));
    const start = button('预览建议', async () => {
      start.disabled = true;
      start.textContent = '正在整理…';
      try {
        const {
          choices
        } = await api('suggest', {
          connection: chooser.dataset.connection
        });
        if (!panel.isConnected) return;
        panel.replaceChildren();
        if (!choices.length) {
          panel.append(el('p', '', '暂时没有需要调整的分类。'));
          return;
        }
        const selected = new Set(choices);
        for (const option of choices) {
          const row = el('label', 'setting');
          const flag = el('input');
          flag.type = 'checkbox';
          flag.checked = true;
          flag.onchange = () => flag.checked ? selected.add(option) : selected.delete(option);
          row.append(flag, el('b', '', option.title), el('p', 'muted', option.previous + ' → ' + option.area));
          panel.append(row);
        }
        const save = button('应用勾选项', async () => {
          save.disabled = true;
          let count = 0;
          for (const {
            id,
            area,
            revision
          } of selected) {
            try {
              await api('edit', {
                id,
                area,
                revision
              });
              count++;
            } catch {/* 有新问答的项目保留当前分类。 */}
          }
          dialog.close();
          await mount();
          tell('已整理 ' + count + ' 个项目，跳过 ' + (selected.size - count) + ' 个');
        }, 'primary');
        panel.append(save);
      } catch (e) {
        start.disabled = false;
        start.textContent = '再试一次';
        panel.prepend(el('p', '', e.message));
      }
    }, 'primary');
    panel.append(start);
  }
  function profile() {
    const panel = el('section', 'land');
    const head = el('div', 'heading');
    head.append(el('h1', '', '学习档案'), el('small', 'muted', catalog.length + ' 个项目'));
    if (!demo && catalog.length) head.append(button('AI 整理', organize, 'primary'));
    const groups = new Map();
    for (const item of catalog) {
      const path = item.archived ? ['已归档'] : item.area.split(/\s*[/›>]\s*/).filter(Boolean).slice(0, 5);
      let group = groups;
      for (const name of path.length ? path : ['自由探索']) {
        if (!group.has(name)) group.set(name, new Map());
        group = group.get(name);
      }
      group.set(item, item);
    }
    function display(tree, level) {
      const container = el('div', 'taxonomy');
      for (const [name, entry] of tree) {
        if (entry instanceof Map) {
          const leaf = el('details', 'category');
          leaf.open = level === 0;
          leaf.append(el('summary', '', name), display(entry, level + 1));
          container.append(leaf);
        } else {
          const row = el('div', 'topic');
          const meter = el('meter');
          meter.value = entry.learned;
          meter.max = entry.count || 1;
          meter.title = '已掌握 ' + entry.learned + ' / ' + entry.count;
          row.append(link(entry.title, href(entry.id, entry.latest)), meter, el('small', 'muted', entry.learned + ' / ' + entry.count));
          if (!demo) row.append(button(entry.archived ? '恢复' : '归档', () => updateBook(entry, {
            archived: !entry.archived
          }).then(() => mount()).catch(report), 'minor'));
          container.append(row);
        }
      }
      return container;
    }
    panel.append(head, display(groups, 0));
    if (!groups.size) panel.append(el('p', 'empty', '完成第一问后，这里会出现你的学习项目。'));
    return panel;
  }
  function editDetails(book) {
    const editor = modal('项目资料');
    const title = el('input', 'field');
    title.value = book.title;
    title.maxLength = 90;
    const area = el('input', 'field');
    area.value = book.area;
    area.maxLength = 60;
    area.placeholder = '机器人 / VLA / 结构';
    const prior = el('textarea', 'field');
    prior.value = book.foundation || '';
    prior.maxLength = 500;
    for (const [label, input] of [['项目名', title], ['分类路径', area], ['已学基础', prior]]) {
      const row = el('label', 'setting', label);
      row.append(input);
      editor.append(row);
    }
    if (!demo) editor.append(button('保存', async () => {
      try {
        await updateBook(book, {
          title: title.value,
          area: area.value,
          foundation: prior.value
        });
        dialog.close();
        mount(true);
      } catch (e) {
        report(e);
      }
    }, 'primary'));
    editor.append(el('h3', '', '资料 · ' + book.sources.length));
    for (const source of book.sources) {
      const row = el('details', 'source');
      row.append(el('summary', '', source.name), el('pre', '', source.text || '仅保留了原文件的引用'));
      if (!demo) row.append(button('从项目移除', async () => {
        try {
          const updated = await updateBook(book, {
            removeSource: source.id
          });
          editDetails(updated);
          mount(true);
        } catch (e) {
          report(e);
        }
      }));
      editor.append(row);
    }
  }
  function study(book, focus) {
    const screen = el('div', 'studio'),
      top = el('div', 'study-bar');
    const current = book.cards.find(c => c.id === focus) || book.cards.at(-1);
    screen.dataset.focus = current?.id || '';
    if (current) pendingLinks.delete(current.id);
    const chapters = book.cards.filter(c => !c.parent);
    const links = new Map();
    for (const c of book.cards) {
      if (!links.has(c.parent)) links.set(c.parent, []);
      links.get(c.parent).push(c);
    }
    const lineage = crumb(current, book),
      start = lineage[0],
      pos = chapters.indexOf(start);
    saved.put('book', book.id);
    if (current) saved.put('cursor:' + book.id, current.id);
    const index = el('nav', 'directory'),
      main = el('div', 'paper'),
      right = el('aside', 'branches');
    const grid = el('div', 'grid');
    grid.id = 'stream';
    let choose;
    const input = compose(book, fn => {
      choose = fn;
    });
    const back = link('←', current?.parent ? href(book.id, current.parent) : '#/', 'back');
    back.title = current?.parent ? '返回上一级' : '回到学习空间';
    const toggle = button('目录', () => screen.classList.toggle('expanded'), 'minor directory-toggle');
    const mapButton = button('路线图', map, 'plain');
    top.append(back, el('h2', '', book.title), toggle, mapButton, button('资料', () => editDetails(book), 'plain'));
    const find = search('在项目中查找');
    const branchList = el('div', 'list');
    function navLink(card, i, level = 0) {
      const row = link('', href(book.id, card.id), 'entry' + (card === current ? ' here' : ''));
      row.title = card.question;
      if (card === current) row.setAttribute('aria-current', 'step');
      const prefix = card.star ? '★' : card.parent ? '↳' : String(i + 1).padStart(2, '0');
      row.append(el('span', 'ordinal r' + (card.rating || 0), prefix), el('span', '', card.question));
      row.style.paddingInlineStart = 8 + Math.min(level, 3) * 11 + 'px';
      return row;
    }
    function fill() {
      branchList.replaceChildren();
      const term = find.value.trim().toLowerCase();
      if (term) {
        for (const [i, c] of book.cards.entries()) {
          const words = [c.question, c.note, ...c.blocks.map(b => b?.md || b?.title || b?.alt)].join(' ').toLowerCase();
          if (words.includes(term)) branchList.append(navLink(c, i));
        }
      } else {
        chapters.forEach((chapter, i) => {
          const item = navLink(chapter, i);
          if (chapter === start) item.classList.add('branch-root');
          const children = links.get(chapter.id) || [];
          if (children.length) item.append(el('small', 'total', children.length));
          branchList.append(item);
          if (chapter === start) lineage.slice(1).forEach((c, j) => branchList.append(navLink(c, j, j + 1)));
        });
      }
    }
    find.oninput = fill;
    fill();
    index.append(el('h3', '', '主线 · ' + chapters.length), find, branchList);
    function map() {
      const body = modal('问题路线图'),
        routes = el('div', 'route-map');
      const seen = new Set();
      function branch(node, n) {
        if (seen.has(node.id)) return;
        seen.add(node.id);
        const point = el('div', 'station'),
          anchor = navLink(node, n);
        anchor.onclick = () => dialog.close();
        point.append(anchor);
        const branches = el('div', 'stops');
        for (const [i, child] of (links.get(node.id) || []).entries()) {
          const segment = branch(child, i);
          if (segment) branches.append(segment);
        }
        if (branches.childElementCount) point.append(branches);
        return point;
      }
      for (const [i, c] of chapters.entries()) routes.append(branch(c, i));
      body.append(routes);
    }
    function askAbout(quote) {
      choose('aside', current.id, quote);
    }
    if (current) {
      const crumbs = el('div', 'crumbs');
      crumbs.append(el('span', '', '第 ' + (pos + 1) + ' 问'));
      for (const c of lineage.slice(0, -1)) {
        const item = link(c.question, href(book.id, c.id));
        item.title = c.question;
        crumbs.append(item, el('span', '', '›'));
      }
      crumbs.append(el('span', 'mode', current.parent ? labels[current.mode] : '主线'));
      if (current.model) crumbs.append(el('small', 'by', current.model));
      main.append(crumbs, el('h1', 'question', current.question));
      if (current.quote) main.append(el('blockquote', '', current.quote));
      for (const url of current.images || []) {
        if (!/^data:image\/(png|jpeg|webp);base64,/.test(url)) continue;
        const img = el('img', 'included');
        img.alt = '问题附图';
        img.src = url;
        main.append(img);
      }
      const answer = el('article', 'answer');
      current.blocks.forEach((part, i) => {
        const component = render(part, book.id + '/' + current.id + '/' + i, {
          quote: askAbout,
          steps,
          lesson: name => choose('learn', null, '', '请带我学习「' + name + '」')
        });
        answer.append(component);
      });
      const selection = button('追问选中内容', () => {
        askAbout(selection.dataset.quote);
        getSelection()?.removeAllRanges();
        selection.hidden = true;
      }, 'primary selected-ask');
      selection.hidden = true;
      answer.onpointerup = () => requestAnimationFrame(() => {
        const range = getSelection();
        const value = String(range || '').trim().slice(0, 2000);
        const valid = value && answer.contains(range.anchorNode) && answer.contains(range.focusNode);
        selection.hidden = !valid;
        if (valid) {
          selection.dataset.quote = value;
          const box = range.getRangeAt(0).getBoundingClientRect();
          selection.style.top = Math.max(68, box.top - 45) + 'px';
          selection.style.left = Math.min(innerWidth - 150, Math.max(12, box.left)) + 'px';
        }
      });
      main.onscroll = () => selection.hidden = true;
      main.append(answer, selection);
      const grade = el('div', 'assessment');
      const reflect = button('我来讲', () => choose('teach', current.id), 'plain');
      const exercise = button('出一道题', () => choose('practice', current.id, '', '换一个条件，出一道题让我自己试试。'), 'plain');
      const status = el('div', 'levels');
      function review() {
        status.replaceChildren();
        for (const [i, word] of ['没懂', '半懂', '懂了'].entries()) {
          const pick = button(word, async () => {
            try {
              const rating = current.rating === i + 1 ? 0 : i + 1;
              await updateBook(book, {
                card: current.id,
                rating
              });
              current.rating = rating;
              review();
              fill();
            } catch (e) {
              report(e);
            }
          }, 'level r' + (i + 1));
          pick.setAttribute('aria-pressed', String(current.rating === i + 1));
          status.append(pick);
        }
      }
      review();
      const star = button(current.star ? '★ 已收藏' : '☆ 收藏', async () => {
        try {
          const next = !current.star;
          await updateBook(book, {
            card: current.id,
            star: next
          });
          current.star = next;
          star.textContent = next ? '★ 已收藏' : '☆ 收藏';
          fill();
        } catch (e) {
          report(e);
        }
      }, 'minor');
      grade.append(reflect, exercise, star, status);
      main.append(grade);
      const adjacent = el('div', 'adjacent');
      if (pos > 0) adjacent.append(link('← 上一问', href(book.id, chapters[pos - 1].id)));
      if (pos >= 0 && pos < chapters.length - 1) adjacent.append(link('下一问 →', href(book.id, chapters[pos + 1].id)));
      main.append(adjacent);
      const children = links.get(current.id) || [];
      const head = el('div', 'side-head');
      head.append(el('h3', '', '插问 · ' + children.length), button('＋ 追问', () => askAbout(''), 'plain'));
      right.append(head);
      if (current.parent) right.append(link('↰ 回到原问题', href(book.id, current.parent), 'parent'));
      for (const child of children) {
        const a = link('', href(book.id, child.id), 'aside-card');
        if (child.quote) a.append(el('small', '', child.quote));
        a.append(el('b', '', child.question), el('small', '', labels[child.mode] || '追问'));
        right.append(a);
      }
      const memo = el('textarea', 'note');
      memo.placeholder = '在这里记下自己的理解…';
      memo.value = current.note || '';
      memo.maxLength = 4000;
      const cacheKey = book.id + '/' + current.id;
      if (cardsCache.has(cacheKey)) memo.value = cardsCache.get(cacheKey);
      memo.oninput = () => cardsCache.set(cacheKey, memo.value);
      const save = button('保存笔记', async () => {
        try {
          await updateBook(book, {
            card: current.id,
            note: memo.value
          });
          cardsCache.delete(cacheKey);
          tell('笔记已保存');
        } catch (e) {
          report(e);
        }
      }, 'minor');
      right.append(memo, save);
    } else {
      main.append(el('h2', '', '第一问'), el('p', 'muted', book.goal || book.title));
      if (!tasks.some(t => t.project === book.id && t.phase === 'pending')) main.append(el('p', 'muted', '在下方输入问题开始学习。'));
    }
    const center = el('div', 'center');
    center.append(main, input);
    grid.append(index, center, right);
    screen.append(top, grid);
    return screen;
  }
  async function mount(keep = false) {
    const pass = ++page,
      previousTop = keep ? root.querySelector('.paper')?.scrollTop : 0;
    const wasWriting = keep && document.activeElement?.matches('.composer textarea');
    const [section, id, card] = location.hash.slice(2).split('/');
    if (dialog.open) dialog.close();
    try {
      const active = section === 'book' && id;
      const pinned = keep && latest?.id === id ? root.querySelector('.studio')?.dataset.focus : null;
      let list, content, current;
      if (active) {
        current = await getBook(id);
        if (!current) throw new Error('项目不存在');
        if (pass !== page) return;
        content = study(current, pinned || card);
      } else {
        if (demo) list = data.samples.map(book => ({
          ...book,
          count: book.cards.length,
          learned: book.cards.filter(c => c.rating === 3).length
        }));else {
          const response = await api('books');
          list = response.books;
          if (response.warnings) tell('有 ' + response.warnings + ' 个项目无法读取，原文件已保留');
        }
        if (pass !== page) return;
        catalog = list;
        content = section === 'profile' ? profile() : home(list.filter(b => !b.archived));
      }
      latest = current;
      const jobs = el('div');
      jobs.id = 'ongoing';
      root.replaceChildren(jobs, content);
      showJobs();
      document.body.classList.toggle('reading', !!active);
      for (const a of document.querySelectorAll('.wc-nav nav a')) {
        if (a.getAttribute('href') === (section === 'profile' ? '#/profile' : '#/')) a.setAttribute('aria-current', 'page');else a.removeAttribute('aria-current');
      }
      if (active) {
        const paper = root.querySelector('.paper');
        if (previousTop) paper.scrollTop = previousTop;
        root.querySelector('.here')?.scrollIntoView({
          block: 'nearest'
        });
      }
      if (wasWriting) root.querySelector('.composer textarea')?.focus();
    } catch (err) {
      if (pass !== page) return;
      root.replaceChildren(el('p', 'empty', err.message), link('回到学习空间', '#/', 'back'));
    }
  }
  window.addEventListener('hashchange', () => mount());
  window.addEventListener('wc-connection', () => tell('连接已切换，进行中的任务保持原样'));
  if (!demo) {
    setInterval(poll, 1400);
    poll();
  }
  mount();
})();
