import { randomUUID, createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, lstatSync, mkdirSync, renameSync, openSync, writeFileSync, fsyncSync, closeSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
export class Notice extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
export const short = (v, n) => typeof v === 'string' ? v.trim().slice(0, n) : '';
export const now = () => new Date().toISOString();
export const keyOK = v => typeof v === 'string' && /^[\w-]{1,100}$/.test(v);
export function read(file, fallback) {
  if (!existsSync(file)) return fallback;
  if (!lstatSync(file).isFile()) throw new Notice('无法打开记录文件');
  return JSON.parse(readFileSync(file, 'utf8'));
}

// 只替换一个项目的快照。写入中断时上一版仍可读。
export function write(file, data) {
  mkdirSync(dirname(file), {
    recursive: true,
    mode: 0o700
  });
  const stage = file + '.' + randomUUID() + '.part';
  const fd = openSync(stage, 'wx', 0o600);
  try {
    try {
      writeFileSync(fd, JSON.stringify(data));
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(stage, file);
  } finally {
    rmSync(stage, {
      force: true
    });
  }
}
export function newBook(input) {
  const title = short(input.title, 90);
  if (!title) throw new Notice('先写下一个想弄懂的问题');
  return {
    schema: 1,
    id: randomUUID(),
    title,
    area: short(input.area, 40) || '自由探索',
    goal: short(input.goal, 500),
    foundation: short(input.foundation, 500),
    created: now(),
    revision: 0,
    cards: [],
    sources: [],
    illustration: null
  };
}
export function summary(book) {
  const {
    id,
    title,
    area,
    created,
    updated,
    illustration,
    cards,
    revision,
    archived
  } = book;
  const last = cards.at(-1);
  const learned = cards.filter(card => card.rating === 3).length;
  return {
    id,
    title,
    area,
    created,
    updated,
    revision,
    illustration,
    archived: !!archived,
    latest: last?.id,
    last: last?.question.slice(0, 90),
    count: cards.length,
    learned,
    main: cards.filter(c => !c.parent).length,
    branch: !!last?.parent
  };
}
export class Library {
  #catalog = new Map();
  constructor(root) {
    this.base = join(root, 'notebooks');
    this.warnings = [];
    mkdirSync(this.base, {
      recursive: true,
      mode: 0o700
    });
    if (!lstatSync(this.base).isDirectory()) throw new Notice('项目目录不可用');
    for (const f of readdirSync(this.base, {
      withFileTypes: true
    })) {
      if (!f.isFile() || !f.name.endsWith('.json')) continue;
      try {
        const book = this.get(f.name.slice(0, -5));
        this.#catalog.set(book.id, summary(book));
      } catch {
        this.warnings.push(f.name);
      }
    }
  }
  path(id) {
    if (!keyOK(id)) throw new Notice('无效的项目编号');
    return join(this.base, id + '.json');
  }
  list() {
    return [...this.#catalog.values()].sort((a, b) => (b.updated || b.created).localeCompare(a.updated || a.created));
  }
  get(id) {
    const book = read(this.path(id));
    if (!book) throw new Notice('找不到这个项目', 404);
    if (book.id !== id || book.schema !== 1 || !Array.isArray(book.cards)) throw new Notice('无法读取这个项目');
    return book;
  }
  #store(book) {
    const descriptor = summary(book);
    write(this.path(book.id), book);
    this.#catalog.set(book.id, descriptor);
    return book;
  }
  add(book) {
    if (existsSync(this.path(book.id))) throw new Notice('已导入过这个项目', 409);
    return this.#store(book);
  }
  edit(id, apply) {
    // 模型等待在外部完成。这里只对最新快照做一次同步变更，避免并发答案互相覆盖。
    const book = this.get(id);
    apply(book);
    book.revision += 1;
    book.updated = now();
    return this.#store(book);
  }
  patch(id, data) {
    return this.edit(id, book => {
      if (data.revision !== undefined && data.revision !== book.revision) throw new Notice('项目已更新，请重新查看整理建议', 409);
      if (data.card) {
        const card = book.cards.find(item => item.id === data.card);
        if (!card) throw new Notice('没有找到所选问题');
        if ([0, 1, 2, 3].includes(data.rating)) card.rating = data.rating;
        if (typeof data.star === 'boolean') card.star = data.star;
        if (typeof data.note === 'string') card.note = short(data.note, 4000);
        return;
      }
      if (typeof data.archived === 'boolean') book.archived = data.archived;
      for (const [name, limit] of Object.entries({
        title: 90,
        area: 60,
        goal: 500,
        foundation: 500
      })) {
        if (short(data[name], limit)) book[name] = short(data[name], limit);
      }
      if (data.removeSource) book.sources = book.sources.filter(s => s.id !== data.removeSource);
    });
  }
}
export function parents(book, from) {
  const index = new Map(book.cards.map(c => [c.id, c]));
  const seen = new Set();
  const chain = [];
  for (let c = index.get(from); c && !seen.has(c.id); c = index.get(c.parent)) {
    seen.add(c.id);
    chain.unshift(c);
  }
  return chain;
}

// 兼容旧数据的边界只在导入器。新项目的问答通过 parent 直接连接。
function safeChild(base, name) {
  const dest = join(base, name);
  return existsSync(dest) && lstatSync(dest).isDirectory() ? dest : null;
}
export function loadArchive(dir) {
  const meta = read(join(dir, 'topic.json'));
  if (!meta?.title) throw new Notice('缺少项目标题');
  const sub = safeChild(dir, 'data');
  const qa = sub && safeChild(sub, 'qa');
  const entries = qa ? readdirSync(qa, {
    withFileTypes: true
  }).filter(f => f.isFile() && f.name.endsWith('.json')).map(f => read(join(qa, f.name))).sort((a, b) => String(a.at).localeCompare(String(b.at))) : [];
  const book = newBook({
    title: meta.title,
    area: meta.area || meta.course?.name || '已导入',
    goal: meta.scope,
    foundation: meta.learner
  });
  book.created = short(meta.createdAt, 40) || book.created;
  book.id = 'import-' + createHash('sha256').update(JSON.stringify([meta.slug, meta.createdAt || null, meta.title])).digest('hex').slice(0, 24);
  book.illustration = meta.illustration || entries.findLast(q => q.illustration)?.illustration || null;
  book.sources = (Array.isArray(meta.sources) ? meta.sources : []).map(s => ({
    id: randomUUID(),
    name: short(s?.name || s?.title || s?.path || s?.url, 240),
    text: short(s?.summary, 3000)
  })).filter(s => s.name);
  const seen = new Set(),
    branches = new Map();
  for (const item of entries) {
    if (!keyOK(item.id) || seen.has(item.id)) throw new Notice('问答编号有重复或缺失');
    seen.add(item.id);
  }
  const media = safeChild(dir, 'media');
  for (const q of entries) {
    const target = q.anchor?.qa || q.retell?.qa || branches.get(q.thread);
    const parent = target !== q.id && seen.has(target) ? target : null;
    if (q.thread) branches.set(q.thread, q.id);
    const images = [];
    for (const rel of Array.isArray(q.images) ? q.images : []) {
      const photo = typeof rel === 'string' && rel.match(/^media\/([\w.-]+\.(png|jpe?g|webp))$/i);
      if (!media || !photo) continue;
      const f = join(media, photo[1]);
      if (!existsSync(f)) continue;
      const info = lstatSync(f);
      if (!info.isFile() || info.size > 5242880) continue;
      const mime = photo[2].toLowerCase().replace(/^jpg$/, 'jpeg');
      images.push('data:image/' + mime + ';base64,' + readFileSync(f, 'base64'));
    }
    book.cards.push({
      id: q.id,
      parent,
      question: short(q.q, 50000) || '课程笔记',
      at: q.at || book.created,
      mode: q.retell ? 'teach' : parent ? 'aside' : 'learn',
      quote: short(q.anchor?.text, 2000),
      model: short(q.model, 120),
      blocks: Array.isArray(q.blocks) ? q.blocks : [],
      images,
      star: !!(q.marks?.length || q.qmarks?.length),
      rating: {
        yes: 3,
        half: 2,
        no: 1
      }[q.got] || 0
    });
  }
  book.updated = book.cards.at(-1)?.at || book.created;
  return book;
}
export function importArchives(from, library) {
  const path = resolve(from);
  if (!lstatSync(path).isDirectory()) throw new Notice('请选择学习资料所在的目录');
  const dirs = existsSync(join(path, 'topic.json')) ? [path] : readdirSync(path, {
    withFileTypes: true
  }).filter(e => e.isDirectory() && !e.name.startsWith('_')).map(e => join(path, e.name)).filter(d => existsSync(join(d, 'topic.json')));
  const report = {
    added: 0,
    skipped: 0,
    failed: 0,
    cards: 0
  };
  for (const folder of dirs) {
    try {
      const book = loadArchive(folder);
      library.add(book);
      report.added++;
      report.cards += book.cards.length;
    } catch (err) {
      if (err.status === 409) report.skipped++;else report.failed++;
    }
  }
  return report;
}
