"""运行本次的实际安装包，使用独立目录和本机模拟客户端检查启动、问答和退出。"""
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
from urllib.error import URLError
from urllib.request import build_opener, ProxyHandler, Request

from release import NODE, VERSION, WINDOWS_HASH, sha


def prepare(dist, root, env):
    win = sys.platform == 'win32'
    suffix = 'Windows-x64.exe' if win else 'Linux-amd64.deb'
    package = dist / f'WenChord-{VERSION}-{suffix}'
    assert f'{sha(package)}  {package.name}' in (dist / 'SHA256SUMS').read_text().splitlines()
    if win:
        local = root / 'Local'
        node = local / 'WenChord' / f'node-v{NODE}.exe'
        node.parent.mkdir(parents=True)
        # 无人值守环境预置同一份运行时。首次下载确认框需另行手测。
        subprocess.run(['curl.exe', '-fsSL', '--retry', '3', '-o', node,
                        f'https://nodejs.org/dist/v{NODE}/win-x64/node.exe'], check=True)
        assert sha(node) == WINDOWS_HASH
        stub = root / 'Roaming/npm/node_modules/@anthropic-ai/claude-code/cli.js'
        stub.parent.mkdir(parents=True)
        env.update(LOCALAPPDATA=str(local), APPDATA=str(root / 'Roaming'), USERPROFILE=str(root),
                   SystemRoot=os.environ['SystemRoot'], PATH=str(Path(os.environ['SystemRoot']) / 'System32'))
        command = [package]
    else:
        subprocess.run(['dpkg-deb', '-x', package, root], check=True)
        subprocess.run(['desktop-file-validate', root / 'usr/share/applications/wenchord.desktop'], check=True)
        app = root / 'opt/wenchord'
        command = [app / 'node', app]
        env.update(HOME=str(root), PATH=str(root), TEST_NODE=str(app / 'node'))
        stub = root / 'client.cjs'
        entry = root / 'claude'
        entry.write_text('#!/bin/sh\nexec "$TEST_NODE" "$HOME/client.cjs" "$@"\n')
        entry.chmod(0o755)
    stub.write_text("""
const assert = require('node:assert/strict');
assert.equal(process.env.HTTPS_PROXY, 'http://127.0.0.1:18182');
assert.ok(process.argv.includes('--no-session-persistence'));
assert.equal(process.argv[process.argv.indexOf('--tools')+1], '');
const input = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
assert.equal(input.message.role, 'user');
assert.match(input.message.content[0].text, /OK|test-question/);
console.log(JSON.stringify({type:'result', result:'OK'}));
""", encoding='utf8')
    return command


def check(dist, root):
    with socket.socket() as probe:
        probe.bind(('127.0.0.1', 0))
        port = probe.getsockname()[1]
    base = f'http://127.0.0.1:{port}'
    data = root / 'records'
    env = dict(WENCHORD_HOME=str(data), WENCHORD_PORT=str(port), WENCHORD_NO_OPEN='1',
               TEMP=str(root), TMP=str(root), TMPDIR=str(root),
               HTTPS_PROXY='http://127.0.0.1:18182', NO_PROXY='localhost,127.0.0.1')
    command = prepare(dist, root, env)
    client = build_opener(ProxyHandler({}))

    def call(path, body=None):
        payload = None if body is None else json.dumps(body).encode()
        req = Request(base + path, payload, {'Origin': base, 'Content-Type': 'application/json'})
        with client.open(req, timeout=15) as response:
            if response.headers.get_content_type() == 'application/json':
                return json.load(response)
            return response.read().decode()

    def launch():
        return subprocess.run(command, cwd=root, env=env, check=True, timeout=25)

    server = None
    if sys.platform == 'win32':
        launch()
    else:
        server = subprocess.Popen(command, cwd=root, env=env)
    ready = False
    try:
        for attempt in range(100):
            try:
                health = call('/health')
                break
            except URLError:
                if attempt == 99:
                    raise
                time.sleep(0.1)
        assert health == dict(name='wenchord', version=VERSION, protocol=2, active=False), health
        ready = True
        assert 'id="bootstrap"' in call('/')
        assert '梯度下降' in call('/_demo/')
        assert call('/assets/academy.js') and call('/assets/katex/katex.min.css')
        assert call('/api/books')['books'] == []
        result = call('/api/connections', dict(id='claude', action='select', test=True))
        assert result == dict(ok=True, proxySource='environment'), result
        assert not (data / 'connections-v2.json').exists()
        book = call('/api/create', dict(title='Preview'))['id']
        job = call('/api/ask', dict(id=book, connection='claude', question='test-question'))
        for _ in range(100):
            task = next(t for t in call('/api/jobs') if t['id'] == job['id'])
            if task['phase'] != 'pending':
                break
            time.sleep(0.1)
        assert task['phase'] == 'done', task
        launch()
        assert call('/api/book/' + book)['cards'][0]['blocks'][0]['md'] == 'OK'
        print('Package startup, demo, simulated Claude, saved lesson and second launch passed.')
    finally:
        if ready:
            assert call('/api/exit', {})['ok']
        if server:
            if not ready:
                server.terminate()
            assert server.wait(timeout=10) == 0


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='WenChord test ', ignore_cleanup_errors=True) as temp:
        check(Path(sys.argv[1]).resolve(), Path(temp))
