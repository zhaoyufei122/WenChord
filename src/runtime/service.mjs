import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { appDir } from './resources.mjs';
import { Library, read, write, Notice, short, newBook } from '../core/notebooks.mjs';
import { createConnections } from '../ai/providers.mjs';
import { Workbench, runModel } from '../ai/coach.mjs';
import { suggestPaths } from '../ai/organize.mjs';
import { asset, page, cover } from '../ui/frame.mjs';
const version = read(join(appDir, 'package.json')).version;
const response = (body, type = 'application/json; charset=utf-8', status = 200) => ({
  body,
  type,
  status
});
function sources(input) {
  if (!Array.isArray(input) || input.length > 12) throw new Notice('一次最多附上 12 个文本文件');
  return input.map(file => ({
    id: randomUUID(),
    name: short(file?.name, 150),
    text: short(file?.text, 12000)
  })).filter(file => file.name && file.text);
}
export function createDesk(config, dependencies = {}) {
  const {
    directory,
    origin
  } = config;
  const library = new Library(directory);
  const profiles = join(directory, 'connections-v2.json');
  const models = dependencies.models || createConnections({
    saved: read(profiles, {}),
    settings: read(join(directory, 'settings.json'), {}),
    persist: value => write(profiles, value)
  });
  const launch = dependencies.launch || runModel;
  const jobs = new Workbench(library, models, launch);
  const pending = () => jobs.all().some(t => t.phase === 'pending');
  async function request(method, pathname, input = {}) {
    if (method === 'GET') {
      if (pathname === '/health') return response({
        name: 'wenchord',
        version,
        protocol: 2,
        active: pending()
      });
      if (pathname === '/' || pathname === '/_demo/') return response(page(models.ui(), pathname !== '/'), 'text/html; charset=utf-8');
      if (pathname.startsWith('/assets/')) {
        const file = asset(pathname.slice('/assets/'.length));
        if (file) return response(file.body, file.type);
      }
      if (pathname === '/api/connections') return response({
        ...models.list(),
        version
      });
      if (pathname === '/api/jobs') return response(jobs.all());
      if (pathname === '/api/books') return response({
        books: library.list().map(({
          illustration,
          ...book
        }) => ({
          ...book,
          cover: cover({
            ...book,
            illustration
          })
        })),
        warnings: library.warnings.length
      });
      if (pathname.startsWith('/api/book/')) return response(library.get(pathname.slice('/api/book/'.length)));
    }
    if (method === 'POST') {
      switch (pathname) {
        case '/api/suggest':
          return response({
            choices: await suggestPaths(library.list(), models.get(input.connection || undefined), launch)
          });
        case '/api/connections':
          {
            let connection;
            try {
              if (!input.test) return response({
                ui: models.change(input)
              });
              connection = models.candidate(input);
            } catch {
              throw new Notice('请检查模型名、地址、密钥或客户端登录状态');
            }
            const work = launch(connection, {
              system: '连接检查，只回复 OK',
              prompt: 'OK',
              images: []
            });
            const timer = setTimeout(work.kill, 22000);
            try {
              const result = await work.done;
              return response({
                ok: !result.error && !!result.text,
                error: result.error,
                proxySource: result.proxySource
              });
            } finally {
              clearTimeout(timer);
            }
          }
        case '/api/create':
          {
            const book = newBook(input);
            book.sources = sources(input.sources || []);
            library.add(book);
            return response({
              id: book.id,
              sourceIds: book.sources.map(s => s.id)
            });
          }
        case '/api/edit':
          return response(library.patch(input.id, input));
        case '/api/materials':
          {
            const files = sources(input.sources);
            library.edit(input.id, book => {
              if (book.sources.length + files.length > 40) throw new Notice('当前项目最多存放 40 条资料');
              book.sources.push(...files);
            });
            return response({
              sourceIds: files.map(s => s.id)
            });
          }
        case '/api/ask':
          {
            if (!Array.isArray(input.images ?? [])) throw new Notice('图片格式有误');
            return response(jobs.ask(input.id, input).task);
          }
        case '/api/cancel':
          return response(jobs.cancel(input.task));
        case '/api/exit':
          {
            if (pending()) throw new Notice('请先停止或等待正在作答的任务', 409);
            dependencies.stop?.();
            return response({
              ok: true
            });
          }
      }
    }
    throw new Notice('找不到这个页面', 404);
  }
  async function handle(req, res) {
    const headers = {
      'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cross-Origin-Resource-Policy': 'same-origin'
    };
    function send({
      status,
      body,
      type
    }) {
      const bytes = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
      res.writeHead(status, {
        ...headers,
        'Content-Type': type
      });
      res.end(bytes);
    }
    try {
      const {
        host,
        origin: from
      } = req.headers;
      if (host !== new URL(origin).host || from && from !== origin) throw new Notice('限本机问弦窗口访问', 403);
      let data = {};
      if (req.method === 'POST') {
        if (from !== origin || req.headers['content-type']?.split(';')[0] !== 'application/json') throw new Notice('无效的请求来源', 403);
        const parts = [];
        let n = 0;
        for await (const chunk of req) {
          n += chunk.length;
          if (n > 18000000) throw new Notice('资料过大', 413);
          parts.push(chunk);
        }
        try {
          data = JSON.parse(Buffer.concat(parts).toString('utf8'));
        } catch {
          throw new Notice('消息格式错误');
        }
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Notice('缺少请求参数');
      }
      send(await request(req.method, new URL(req.url, origin).pathname, data));
    } catch (err) {
      send(response({
        message: err instanceof Notice ? err.message : '服务暂时无法处理，请检查数据目录'
      }, undefined, err.status || 500));
    }
  }
  return {
    handle,
    request,
    library,
    jobs
  };
}
export function listen(config) {
  const server = createServer();
  const desk = createDesk(config, {
    stop: () => setImmediate(() => server.close())
  });
  server.on('request', desk.handle);
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.port, '127.0.0.1', () => resolve(server));
  });
}
