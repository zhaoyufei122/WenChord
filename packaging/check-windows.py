"""在 Windows CI 上启动待发布的 EXE，用模拟 Claude 客户端验证桌面连接。"""
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
from urllib.request import build_opener, ProxyHandler, Request

from release import NODE, VERSION, WINDOWS_HASH, sha


def smoke(dist):
    exe = dist / f'WenChord-{VERSION}-Windows-x64.exe'
    assert f'{sha(exe)}  {exe.name}' in (dist / 'SHA256SUMS').read_text().splitlines()
    with tempfile.TemporaryDirectory(prefix='wc desktop ', ignore_cleanup_errors=True) as temp:
        root = Path(temp)
        local, roaming, data = root / 'Local', root / 'Roaming', root / 'lessons'
        node = local / 'WenChord' / f'node-v{NODE}.exe'
        node.parent.mkdir(parents=True)
        # 预置并校验与启动器相同的运行环境，跳过需要人工确认的首次下载。
        subprocess.run(['curl.exe', '-fsSL', '--retry', '3', '-o', node,
                        f'https://nodejs.org/dist/v{NODE}/win-x64/node.exe'], check=True)
        assert sha(node) == WINDOWS_HASH
        stub = roaming / 'npm/node_modules/@anthropic-ai/claude-code/cli.js'
        stub.parent.mkdir(parents=True)
        stub.write_text("""
const assert = require('node:assert/strict');
assert.equal(process.env.HTTPS_PROXY, 'http://127.0.0.1:18182');
assert.ok(process.argv.includes('--safe-mode'));
assert.equal(process.argv[process.argv.indexOf('--tools')+1], '');
assert.match(require('node:fs').readFileSync(0,'utf8'), /OK/);
console.log(JSON.stringify({type:'result',subtype:'success',result:'OK'}));
""", encoding='utf8')
        with socket.socket() as s:
            s.bind(('127.0.0.1', 0))
            port = s.getsockname()[1]
        env = {k: os.environ[k] for k in ['SystemRoot', 'TEMP', 'TMP', 'ProgramFiles', 'ProgramFiles(x86)']}
        env.update(LOCALAPPDATA=str(local), APPDATA=str(roaming), USERPROFILE=str(root),
                   PATH=str(Path(env['SystemRoot']) / 'System32'), WENCHORD_HOME=str(data),
                   WENCHORD_PORT=str(port), HTTPS_PROXY='http://127.0.0.1:18182', NO_PROXY='localhost,127.0.0.1')
        base = f'http://127.0.0.1:{port}'
        client = build_opener(ProxyHandler({}))

        def call(route, body=None):
            req = Request(base + route, None if body is None else json.dumps(body).encode(),
                          {'Origin': base, 'Content-Type': 'application/json'})
            with client.open(req, timeout=15) as response:
                return json.load(response)

        subprocess.run([exe], env=env, cwd=root, timeout=45, check=True)
        state = call('/__vl')
        assert state['app'] == 'wenchord' and state['version'] == VERSION
        try:
            result = call('/api/connections', {'id': 'claude', 'action': 'select', 'test': True})
            assert result == {'ok': True, 'proxySource': 'environment'}, result
            assert not (data / 'connections.json').exists()
            print('Windows EXE started, simulated Claude test passed, no account or learning data used.')
        finally:
            call('/api/exit', {})


if __name__ == '__main__':
    if sys.platform != 'win32' or os.getenv('GITHUB_ACTIONS') != 'true':
        raise SystemExit('Run on a fresh Windows GitHub Actions runner.')
    smoke(Path(sys.argv[1]).resolve())
