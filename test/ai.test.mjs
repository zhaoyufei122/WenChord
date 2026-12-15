import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough, Writable } from 'node:stream';
import { existsSync } from 'node:fs';
import { startClaude } from '../src/ai/terminal.mjs';
import { backendConfig, startCompatible } from '../src/ai/chat-completions.mjs';
import { configureClaudeProxy } from '../src/ai/claude-proxy.mjs';
import { createConnections } from '../src/ai/providers.mjs';
import { classify } from '../src/ai/coach.mjs';
const receiver = {
  type: 'image/png',
  data: 'BAUG'
};
const request = {
  system: '讲清原因',
  prompt: '为什么会这样？',
  images: [receiver]
};
const flags = {
  WENCHORD_PROVIDER: 'compatible',
  WENCHORD_MODEL: 'local',
  WENCHORD_API_KEY: 'sample-key'
};
const cfg = backendConfig({}, flags);
test('只允许本地 HTTP 或 HTTPS，密钥不放在网址里', () => {
  for (const url of ['http://example.org', 'ftp://localhost', 'https://demo.invalid/?token=abc', 'https://u:p@demo.invalid']) {
    assert.throws(() => backendConfig({
      baseUrl: url
    }, flags));
  }
  assert.equal(cfg.endpoint, 'http://127.0.0.1:11434/v1/chat/completions');
});
test('连接列表和持久化配置不暴露会话密钥，重启需要重新提供', () => {
  let saved;
  const registry = () => createConnections({
    saved,
    settings: {},
    env: {},
    client: () => null,
    persist: value => saved = value
  });
  const hub = registry();
  const current = hub.change({
    action: 'add',
    model: 'test',
    baseUrl: 'https://models.example.org/v1',
    key: 'secret-for-test'
  });
  assert.equal(hub.get().key, 'secret-for-test');
  assert.equal(hub.ui().ready, true);
  assert.doesNotMatch(JSON.stringify([saved, hub.list(), current]), /secret-for-test/);
  const next = registry();
  assert.equal(next.get().ready, false);
  next.change({
    id: current.id,
    action: 'select',
    key: 'different-secret'
  });
  assert.equal(next.get().key, 'different-secret');
  next.change({
    id: current.id,
    action: 'remove'
  });
  assert.equal(next.ui().ready, false);
});
test('图文问题可接收分段包含多字节汉字的响应', async () => {
  const response = await startCompatible(cfg, request, async (url, {
    body,
    headers
  }) => {
    assert.equal(url, cfg.endpoint);
    assert.equal(headers.Authorization, 'Bearer sample-key');
    assert.match(JSON.parse(body).messages[1].content[0].image_url.url, /^data:image\/png;base64,/);
    const item = s => 'data: ' + JSON.stringify({
      choices: [{
        delta: {
          content: s
        }
      }]
    }) + '\r\n\r\n';
    const buffer = new TextEncoder().encode(item('回') + item('答') + 'data: [DONE]\n\n');
    return new Response(new ReadableStream({
      start(c) {
        for (const b of buffer) c.enqueue(new Uint8Array([b]));
        c.close();
      }
    }));
  }).done;
  assert.equal(response.text, '回答');
});
test('中断与身份错误分别报告，不提交错误信息中的私人数据', async () => {
  const job = startCompatible(cfg, request, (_, opts) => new Promise((resolve, reject) => opts.signal.addEventListener('abort', reject)));
  job.kill();
  assert.equal((await job.done).error, 'cancelled');
  const rejected = await startCompatible(cfg, request, async () => new Response('sample-key', {
    status: 401
  })).done;
  assert.equal(rejected.error, 'session_expired');
  assert.doesNotMatch(JSON.stringify(rejected), /sample-key/);
});
test('桌面版只为 Claude 补充系统代理，优先保留终端的配置', async () => {
  const linux = {},
    win = {},
    existing = {
      HTTPS_PROXY: 'http://localhost:5020'
    };
  const system = async k => ({
    mode: "'manual'",
    'http.host': "'localhost'",
    'http.port': '1234',
    'ignore-hosts': '[]',
    'https.host': "''",
    'https.port': '0'
  })[k];
  const registry = async k => ({
    ProxyEnable: '1',
    ProxyServer: 'https=localhost:9876'
  })[k];
  assert.equal(await configureClaudeProxy(linux, 'linux', system), 'system');
  assert.equal(linux.HTTPS_PROXY, 'http://localhost:1234');
  assert.equal(await configureClaudeProxy(win, 'win32', registry), 'system');
  assert.equal(win.HTTPS_PROXY, 'http://localhost:9876');
  assert.equal(await configureClaudeProxy(existing, 'linux', system), 'environment');
  assert.equal(existing.HTTPS_PROXY, 'http://localhost:5020');
});
test('Claude 命令行协议只传已选择的文字和图片，清理临时工作目录', async () => {
  let sent, work;
  function launch(path, args, options) {
    work = options.cwd;
    assert.ok(existsSync(work));
    assert.equal(args[args.indexOf('--tools') + 1], '');
    assert.ok(args.includes('--no-session-persistence'));
    assert.equal(options.env.WENCHORD_API_KEY, undefined);
    const proc = new EventEmitter();
    proc.stderr = new PassThrough();
    proc.stdout = new PassThrough();
    proc.stdin = new Writable({
      write(text, enc, cb) {
        sent = JSON.parse(text.toString());
        setImmediate(() => {
          proc.stdout.end('{"type":"result","result":"推导"}\n');
          proc.emit('close', 0);
        });
        cb();
      }
    });
    return proc;
  }
  const output = await startClaude({
    cli: {
      program: 'claude',
      args: []
    }
  }, request, classify, launch, async () => 'none').done;
  assert.equal(output.text, '推导');
  assert.equal(sent.message.content[0].source.media_type, 'image/png');
  assert.match(sent.message.content[1].text, /为什么/);
  assert.equal(existsSync(work), false);
});
