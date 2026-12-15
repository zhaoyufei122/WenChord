import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdtempSync, rmSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createDesk } from '../src/runtime/service.mjs';
import { newBook, Library, write, loadArchive, parents, importArchives } from '../src/core/notebooks.mjs';
import { Workbench, decode, compose } from '../src/ai/coach.mjs';
import { suggestPaths } from '../src/ai/organize.mjs';
function setup(t) {
  const directory = mkdtempSync(join(tmpdir(), 'wc-tests-'));
  t.after(() => rmSync(directory, {
    recursive: true,
    force: true
  }));
  const library = new Library(directory);
  const book = library.add(newBook({
    title: '微分',
    foundation: '会算斜率'
  }));
  return {
    library,
    book,
    directory
  };
}
test('归档和恢复不改变已有问答，笔记与收藏保存在最新快照', t => {
  const {
    library,
    book,
    directory
  } = setup(t);
  library.edit(book.id, item => item.cards.push({
    id: 'a',
    question: '为什么',
    blocks: []
  }));
  library.patch(book.id, {
    card: 'a',
    note: '想到一个例子',
    rating: 3,
    star: true
  });
  library.patch(book.id, {
    archived: true
  });
  assert.equal(new Library(directory).list()[0].learned, 1);
  const current = library.patch(book.id, {
    archived: false
  });
  assert.equal(current.cards[0].note, '想到一个例子');
  assert.equal(current.cards[0].star, true);
  assert.equal(current.revision, 4);
});
test('拒绝越界的书本编号和过时的分类预览', t => {
  const {
    library,
    book
  } = setup(t);
  assert.throws(() => library.get('../settings'));
  library.patch(book.id, {
    area: '数学',
    revision: 0
  });
  assert.throws(() => library.patch(book.id, {
    area: '另一个目录',
    revision: 0
  }), {
    status: 409
  });
  assert.equal(library.get(book.id).area, '数学');
});
test('导入器保留父子与连续追问，重复运行不产生第二份', t => {
  const {
    library,
    directory
  } = setup(t);
  const folder = join(directory, 'sample');
  write(join(folder, 'topic.json'), {
    title: '线代',
    slug: 'linear'
  });
  for (const [index, entry] of [{
    id: 't0'
  }, {
    id: 't1',
    thread: 'b',
    anchor: {
      qa: 't0',
      text: '投影'
    }
  }, {
    id: 't2',
    thread: 'b'
  }, {
    id: 't3',
    retell: {
      qa: 't2'
    }
  }].entries()) write(join(folder, 'data', 'qa', entry.id + '.json'), {
    ...entry,
    q: 'q',
    at: '0' + index
  });
  const archive = loadArchive(folder);
  assert.deepEqual(parents(archive, 't3').map(c => c.id), ['t0', 't1', 't2', 't3']);
  assert.equal(importArchives(folder, library).added, 1);
  assert.equal(importArchives(folder, library).skipped, 1);
  assert.equal(existsSync(join(folder, 'notebooks')), false);
});
test('单份损坏记录不会阻止其他项目显示，也不会被覆盖', t => {
  const {
    directory
  } = setup(t);
  const file = join(directory, 'notebooks', 'broken.json');
  writeFileSync(file, 'oops');
  const lib = new Library(directory);
  assert.equal(lib.list().length, 1);
  assert.equal(lib.warnings.length, 1);
  assert.equal(readFileSync(file, 'utf8'), 'oops');
});
test('循环引用会终止，支线只包含祖先，资料显式选择', t => {
  const {
    book
  } = setup(t);
  book.cards = [{
    id: 'a',
    parent: 'b',
    question: 'A',
    blocks: []
  }, {
    id: 'b',
    parent: 'a',
    question: 'B',
    blocks: []
  }, {
    id: 'c',
    question: '不要发给 AI',
    blocks: []
  }];
  book.sources = [{
    id: 'one',
    text: '范围内'
  }, {
    id: 'two',
    text: '其他资料'
  }];
  const request = compose(book, {
    question: '接着讲',
    parent: 'b',
    sourceIds: ['one']
  });
  const data = JSON.parse(request.prompt);
  assert.deepEqual(data.previous.map(r => r.question), ['A', 'B']);
  assert.equal(data.readings.length, 1);
  assert.doesNotMatch(request.prompt, /其他资料|不要发给 AI/);
  assert.equal(JSON.parse(compose(book, {
    question: 'a'
  }).prompt).readings, undefined);
});
test('并发任务分别使用启动时的模型，后完成的回答不会覆盖先完成的回答', async t => {
  const {
      library,
      book
    } = setup(t),
    pending = [];
  const desk = new Workbench(library, {
    get: id => ({
      ui: {
        label: id
      }
    })
  }, (connection, req) => {
    const done = new Promise(resolve => pending.push({
      connection,
      req,
      resolve
    }));
    return {
      done,
      kill() {}
    };
  });
  const a = desk.ask(book.id, {
    question: '出题',
    mode: 'practice',
    connection: 'model1'
  });
  const b = desk.ask(book.id, {
    question: '解释',
    connection: 'model2'
  });
  pending[1].resolve({
    text: '先返回的解释'
  });
  await b.settled;
  pending[0].resolve({
    text: '稍后完成的题目'
  });
  await a.settled;
  const cards = library.get(book.id).cards;
  assert.deepEqual(cards.map(c => c.model), ['model2', 'model1']);
  assert.equal(cards[1].mode, 'practice');
  assert.equal(cards[0].blocks[0].md, '先返回的解释');
  assert.equal(desk.all().filter(j => j.phase === 'done').length, 2);
});
test('取消后到达的答案和失败的请求都不会写进项目', async t => {
  const {
    library,
    book
  } = setup(t);
  let cancelled = false;
  const models = {
    get: () => ({
      ui: {
        label: '本机'
      }
    })
  };
  const desk = new Workbench(library, models, () => ({
    done: Promise.resolve({
      text: '迟到的答案'
    }),
    kill() {
      cancelled = true;
    }
  }));
  const task = desk.ask(book.id, {
    question: 'Q'
  });
  desk.cancel(task.task.id);
  await task.settled;
  assert.equal(cancelled, true);
  const offline = new Workbench(library, models, () => ({
    done: Promise.resolve({
      error: 'network'
    }),
    kill() {}
  }));
  await offline.ask(book.id, {
    question: 'Q'
  }).settled;
  assert.equal(offline.all()[0].phase, 'failed');
  assert.equal(library.get(book.id).cards.length, 0);
});
test('教学格式能还原步骤、课程、图和练习，也能接受纯文字', () => {
  const answer = decode(JSON.stringify({
    lead: '起点',
    syllabus: ['代数', '几何'],
    steps: [{
      caption: '代入',
      math: 't=0'
    }],
    check: '换成负数呢？',
    graph: {
      formula: 'x^2',
      start: -2,
      end: 2
    }
  }));
  assert.deepEqual(answer.blocks.map(b => b.kind || b.t), ['text', 'course', 'steps', 'plot', 'check']);
  assert.equal(decode('不是 JSON 的短解释').blocks[0].md, '不是 JSON 的短解释');
  assert.throws(() => decode('  '));
});
test('整理项目只提交标题和分类，确认前不落盘', async t => {
  const {
    library,
    book
  } = setup(t);
  const choices = await suggestPaths(library.list(), {}, (cfg, req) => {
    assert.deepEqual(Object.keys(JSON.parse(req.prompt)[0]), ['title', 'area']);
    return {
      done: Promise.resolve({
        text: '["数学 / 导数"]'
      })
    };
  });
  assert.equal(choices.length, 1);
  assert.equal(library.get(book.id).area, '自由探索');
  assert.equal(choices[0].area, '数学 / 导数');
  await assert.rejects(suggestPaths(library.list(), {}, () => ({
    done: Promise.resolve({
      text: '[]'
    })
  })));
});
const origin = 'http://127.0.0.1:4196';
function local(t) {
  const {
    directory
  } = setup(t);
  const model = {
    id: 'local',
    ui: {
      id: 'local',
      label: '测试',
      ready: true
    },
    ready: true
  };
  const app = createDesk({
    directory,
    origin
  }, {
    models: {
      get: () => model,
      ui: () => model.ui,
      list: () => ({
        items: [model.ui]
      }),
      candidate: () => model,
      change: () => model.ui
    },
    launch: () => ({
      done: Promise.resolve({
        text: '{"lead":"收到"}'
      }),
      kill() {}
    })
  });
  async function send(path, body, overrides = {}, method = body ? 'POST' : 'GET') {
    const req = Readable.from(body ? [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))] : []);
    Object.assign(req, {
      method,
      url: path,
      headers: {
        host: '127.0.0.1:4196',
        origin,
        'content-type': 'application/json',
        ...overrides
      }
    });
    let code, headers, raw;
    await app.handle(req, {
      writeHead(n, h) {
        code = n;
        headers = h;
      },
      end(output) {
        raw = output;
      }
    });
    return {
      code,
      headers,
      raw,
      json: () => JSON.parse(raw)
    };
  }
  return {
    send,
    app
  };
}
test('真实请求处理器完成首页、创建、提问、评价和停止', async t => {
  const {
    send
  } = local(t);
  const home = await send('/');
  assert.equal(home.code, 200);
  assert.match(home.raw, /wc-model/);
  assert.match(home.headers['Content-Security-Policy'], /frame-ancestors 'none'/);
  const {
    id
  } = (await send('/api/create', {
    title: '小课'
  })).json();
  const job = (await send('/api/ask', {
    id,
    question: '第二步呢？',
    connection: 'local'
  })).json();
  assert.equal(job.phase, 'pending');
  await new Promise(r => setImmediate(r));
  const result = (await send('/api/book/' + id)).json();
  assert.equal(result.cards[0].blocks[0].md, '收到');
  const update = (await send('/api/edit', {
    id,
    card: job.id,
    rating: 2
  })).json();
  assert.equal(update.cards[0].rating, 2);
  assert.equal((await send('/api/exit', {})).code, 200);
});
test('拒绝跨来源、错误主机名、非 JSON、非法路径和无效图片', async t => {
  const {
    send,
    app
  } = local(t);
  assert.equal((await send('/api/create', {}, {
    origin: 'https://example.org'
  })).code, 403);
  assert.equal((await send('/api/books', null, {
    host: 'example.org'
  })).code, 403);
  assert.equal((await send('/api/create', {}, {
    'content-type': 'text/plain'
  })).code, 403);
  assert.equal((await send('/api/create', '{')).code, 400);
  assert.equal((await send('/assets/../../package.json')).code, 404);
  assert.equal((await send('/assets/academy.js')).code, 200);
  const id = app.library.list()[0].id;
  assert.equal((await send('/api/ask', {
    id,
    question: 'Q',
    images: ['data:text/html,hello']
  })).code, 400);
  assert.equal(app.library.get(id).cards.length, 0);
});
