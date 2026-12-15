import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { configureClaudeProxy } from './claude-proxy.mjs';
export function startClaude(cfg, request, classify, launch = spawn, configure = configureClaudeProxy) {
  const aborter = new AbortController();
  let proxySource = 'none',
    timeout;
  async function execute() {
    const environment = {
      ...process.env
    };
    delete environment.WENCHORD_API_KEY;
    delete environment.CLAUDECODE;
    proxySource = await configure(environment);
    if (aborter.signal.aborted) return {
      error: 'cancelled'
    };
    const scratch = mkdtempSync(join(tmpdir(), 'wc-chat-'));
    const args = cfg.cli.args.concat(['--print', '--no-session-persistence', '--tools', '', '--verbose', '--input-format', 'stream-json', '--output-format', 'stream-json']);
    try {
      const client = launch(cfg.cli.program, args, {
        env: environment,
        cwd: scratch,
        windowsHide: true,
        signal: aborter.signal
      });
      timeout = setTimeout(() => aborter.abort('timeout'), 300000);
      const parts = (request.images || []).map(({
        type,
        data
      }) => ({
        type: 'image',
        source: {
          type: 'base64',
          media_type: type,
          data
        }
      }));
      parts.push({
        type: 'text',
        text: request.system + '\n\n' + request.prompt
      });
      let diagnostics = '',
        failure,
        last = '';
      client.on('error', err => {
        failure = err.code === 'ENOENT' ? 'no_cli' : 'upstream_error';
      });
      client.stderr.setEncoding('utf8').on('data', chunk => {
        diagnostics = (diagnostics + chunk).slice(-4000);
      });
      client.stdin.on('error', () => {});
      const closed = new Promise(resolve => client.once('close', resolve));
      const stream = createInterface({
        input: client.stdout,
        crlfDelay: Infinity
      });
      client.stdin.end(JSON.stringify({
        type: 'user',
        message: {
          role: 'user',
          content: parts
        }
      }) + '\n');
      for await (const line of stream) {
        let event;
        try {
          event = JSON.parse(line);
        } catch {
          continue;
        }
        if (event.type === 'result') {
          last = event.result || '';
          if (event.is_error) failure = classify(last);
        }
      }
      const status = await closed;
      if (aborter.signal.aborted) return {
        error: aborter.signal.reason === 'timeout' ? 'network' : 'cancelled'
      };
      if (failure || status || !last) return {
        error: failure || classify(diagnostics)
      };
      return {
        text: last
      };
    } finally {
      clearTimeout(timeout);
      rmSync(scratch, {
        force: true,
        recursive: true
      });
    }
  }
  const done = execute().catch(() => ({
    error: 'upstream_error'
  })).then(result => ({
    ...result,
    proxySource
  }));
  return {
    done,
    kill: () => aborter.abort()
  };
}
