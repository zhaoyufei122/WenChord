#!/usr/bin/env python3
"""在 x86_64 Linux 本地生成内测版，不联网，不读取用户的学习数据。"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tarfile
import tempfile

sys.dont_write_bytecode = True
from coff import assemble, compile_c, imports

REPO = Path(__file__).resolve().parents[1]
VERSION = json.loads((REPO / 'package.json').read_text())['version']
NODE = '22.23.2'
# https://nodejs.org/en/blog/release/v22.23.2
LINUX_HASH = 'd60acfe00a2932254bb0ad20e01b0d74397a0875595de719654b214f4b03f307'
WINDOWS_HASH = '0d0f5e39f9f3d9587bc19f73eab3c2c9c4903fd02d6dbf9c853dd81b3d95fad4'
TAR = 'node-v'+NODE+'-linux-x64'
RUNTIME = Path.home()/'.nvm/.cache/bin'/TAR/(TAR+'.tar.xz')
# 只打包明确列出的运行文件，源码、个人目录和测试彼此独立。
FILES = """LICENSE package.json src/wenchord.mjs src/assets/mark.svg
  src/runtime/environment.mjs src/runtime/resources.mjs src/runtime/server.mjs src/runtime/window.mjs
  src/learning/examples.mjs src/learning/knowledge-tree.mjs src/learning/library.mjs src/learning/mastery.mjs
  src/ai/providers.mjs src/ai/chat-completions.mjs src/ai/claude-proxy.mjs
  src/ai/prompts/lesson.md src/ai/prompts/plan.md src/ai/prompts/review.md
  src/ai/prompts/organize.md src/ai/prompts/materials.md
  src/ui/pages.mjs src/ui/shell.mjs src/ui/illustrations.mjs src/ui/theme.css
  src/ui/lesson.html src/ui/library.html src/ui/profile.html src/ui/model-picker.html src/ui/settings.html
  vendor/README.md vendor/marked.min.js vendor/marked.LICENSE.md vendor/purify.min.js
  vendor/dompurify.LICENSE vendor/katex/LICENSE vendor/katex/katex.min.js vendor/katex/katex.min.css""".split()
DLLS = {
    'KERNEL32': 'GetEnvironmentVariableW CreateDirectoryW SetCurrentDirectoryW GetLastError CreateMutexW CreateFileW ReadFile WriteFile CloseHandle MoveFileExW DeleteFileW CreateProcessW WaitForSingleObject GetExitCodeProcess ExitProcess',
    'USER32': 'MessageBoxW CreateWindowExW UpdateWindow DestroyWindow PeekMessageW DispatchMessageW IsWindow',
    'WININET': 'InternetOpenW InternetOpenUrlW InternetReadFile InternetCloseHandle',
    'bcrypt': 'BCryptOpenAlgorithmProvider BCryptCreateHash BCryptHashData BCryptFinishHash BCryptDestroyHash BCryptCloseAlgorithmProvider',
}


def sha(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def runtime(archive):
    if sha(archive) != LINUX_HASH:
        raise ValueError('Node.js 运行时校验失败')
    with tarfile.open(archive, 'r:xz') as src:
        for name in ('bin/node','LICENSE'):
            with src.extractfile(TAR+'/'+name) as source, open(Path(name).name, 'wb') as target:
                shutil.copyfileobj(source, target)
    Path('node').chmod(0o755)


def sources():
    fonts = sorted((REPO/'vendor/katex/fonts').glob('KaTeX_*.woff2'))
    assert len(fonts) == 20
    paths = [REPO/f for f in FILES]+fonts
    assert all(not p.is_symlink() and p.is_file() for p in paths)
    return {**{p.relative_to(REPO).as_posix():p.read_bytes() for p in paths},
            'NODE-LICENSE.txt':Path('LICENSE').read_bytes()}


def resources():
    # 从项目图标取 PNG，打包成 Win32 标准图标组及应用清单。
    icns = (REPO/'src/assets/icon.icns').read_bytes()
    pos, icons = 8, {}
    while pos < len(icns):
        length, = struct.unpack_from('>I', icns, pos+4)
        image = icns[pos+8:pos+length]
        w,h = struct.unpack_from('>II', image, 16)
        if w==h and w in (16,32,64,128,256):
            icons[w] = image
        pos+=length
    group = struct.pack('<HHH',0,1,len(icons))
    for i,(size,png) in enumerate(icons.items(),1):
        group += struct.pack('<BBBBHHIH',size%256,size%256,0,0,1,32,len(png),i)
    manifest = b'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
<trustInfo xmlns="urn:schemas-microsoft-com:asm.v3"><security><requestedPrivileges>
<requestedExecutionLevel level="asInvoker" uiAccess="false"/>
</requestedPrivileges></security></trustInfo></assembly>'''
    table = {3:list(icons.values()),14:[group],24:[manifest]}
    asm = ['.section .rsrc,"dr"', 'root:']
    payload = []

    def directory(entries):
        asm.append(f'.long 0,0,0,{len(entries)}<<16')
        for name,label,branch in entries:
            asm.append(f'.long {name}, {label}-root'+(' + 0x80000000' if branch else ''))

    directory([(n,'type'+str(n),True) for n in table])
    for n,values in table.items():
        asm.append(f'type{n}:')
        directory([(i,f'lang{n}_{i}',True) for i in range(1,len(values)+1)])
        for i,raw in enumerate(values,1):
            label=f'res{n}_{i}'
            asm.append(f'lang{n}_{i}:')
            directory([(0,label,False)])
            asm.extend([label+':','.rva '+label+'_data',f'.long {len(raw)},0,0'])
            Path(label).write_bytes(raw)
            payload.extend(['.balign 4',label+'_data:',f'.incbin "{label}"'])
    return '\n'.join(asm+payload)+'\n'


def windows(data, out):
    dirs = set()
    table, blob = [], bytearray()
    for name,raw in sorted(data.items()):
        dirs.update(p.as_posix() for p in Path(name).parents if p!=Path('.'))
        table.append('  {L%s,%d,%d},' % (json.dumps(name.replace('/','\\')),len(blob),len(raw)))
        blob.extend(raw)
    Path('assets.bin').write_bytes(blob)
    folder = 'v'+VERSION+'-'+sha(Path('assets.bin'))[:10]
    header = [
        f'static const W applicationFolder[]=L"\\\\{folder}";',
        f'static const W nodeFile[]=L"\\\\node-v{NODE}.exe";',
        f'static const W nodeURL[]=L"https://nodejs.org/dist/v{NODE}/win-x64/node.exe";',
        'static const Byte expected[]={'+','.join(str(v) for v in bytes.fromhex(WINDOWS_HASH))+'};',
        'enum { pathMargin=%d };' % (16+len(folder)+max(map(len,data))),
        'static const Str dirs[]={'+','.join('L'+json.dumps(p.replace('/','\\')) for p in sorted(dirs))+'};',
        'static const Asset files[]={',*table,'};',
    ]
    Path('bundle.h').write_text('\n'.join(header)+'\n')
    asm=compile_c(REPO/'packaging/windows.c')
    asm+='\n.section .rdata,"dr"\n.globl assets\nassets:\n.incbin "assets.bin"\n'
    assemble(asm,'launcher.obj')
    assemble(resources(),'icons.obj')
    libs=[imports(name,functions.split()) for name,functions in DLLS.items()]
    exe=out/f'WenChord-{VERSION}-Windows-x64.exe'
    subprocess.run(['ld','-m','i386pep','--subsystem','windows:6.0','--entry','entry',
                    '--dynamicbase','--nxcompat','--no-insert-timestamp','--strip-all',
                    'launcher.obj','icons.obj',*libs,'-o',exe],check=True)
    info=subprocess.check_output(['objdump','-p',exe],text=True)
    assert 'Windows GUI' in info and '.rsrc' in info and 'DYNAMIC_BASE' in info
    assert all(fn in info for functions in DLLS.values() for fn in functions.split())
    # 逐字节校验整个程序清单及 Node.js 的固定摘要。
    binary=exe.read_bytes()
    assert binary.count(blob)==1 and bytes.fromhex(WINDOWS_HASH) in binary
    return exe


def linux(data,out):
    root=Path('deb')
    app=root/'opt/wenchord'
    for name,body in data.items():
        dst=app/name
        dst.parent.mkdir(exist_ok=True,parents=True)
        dst.write_bytes(body)
    shutil.copy('node',app/'node')
    (app/'src/desktop').mkdir(exist_ok=True)
    for file in ('main.cjs','preload.cjs','package.json','icon.png'):
        shutil.copyfile(REPO/'src/desktop'/file,app/'src/desktop'/file)

    def put(name,text,mode=0o644):
        dst=root/name
        dst.parent.mkdir(exist_ok=True,parents=True)
        dst.write_text(text)
        dst.chmod(mode)

    put('DEBIAN/control',f'''Package: wenchord
Version: {VERSION}
Architecture: amd64
Maintainer: WenChord <wenchord@localhost>
Section: education
Priority: optional
Depends: libc6 (>= 2.28), libstdc++6, libgcc-s1, xdg-utils
Description: WenChord interactive learning with personal AI connections
 Includes Node.js {NODE} and local learning pages.
''')
    put('usr/bin/wenchord','''#!/bin/sh
export PATH="$HOME/.local/bin:/opt/wenchord:$PATH"
exec /opt/wenchord/node /opt/wenchord "$@"
''',0o755)
    put('usr/share/applications/wenchord.desktop','''[Desktop Entry]
Type=Application
Name=问弦 WenChord
Comment=用自己的 AI 提问、复述和练习
Exec=/usr/bin/wenchord
Icon=wenchord
Terminal=false
Categories=Education;
StartupNotify=false
StartupWMClass=wenchord
Keywords=WenChord;学习;问弦;
''')
    put('usr/share/icons/hicolor/scalable/apps/wenchord.svg',(REPO/'src/assets/mark.svg').read_text())
    icon=root/'usr/share/icons/hicolor/256x256/apps/wenchord.png'
    icon.parent.mkdir(exist_ok=True,parents=True)
    shutil.copyfile(app/'src/desktop/icon.png',icon)
    put('usr/share/doc/wenchord/copyright',(REPO/'LICENSE').read_text())
    deb=out/f'WenChord-{VERSION}-Linux-amd64.deb'
    subprocess.run(['dpkg-deb','--root-owner-group','-Zxz','-z3','--build',root,deb],check=True,
                   env={**os.environ,'SOURCE_DATE_EPOCH':'1785369600'})
    return deb


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out',type=Path,default=REPO/'local/releases'/('v'+VERSION)/'share')
    parser.add_argument('--runtime',type=Path,default=RUNTIME)
    parser.add_argument('--windows-only',action='store_true')
    args=parser.parse_args()
    out=args.out.resolve()
    out.mkdir(parents=True,exist_ok=True)
    archive=args.runtime.resolve()
    with tempfile.TemporaryDirectory(prefix='wenchord-release-') as tmp:
        os.chdir(tmp)
        runtime(archive)
        data=sources()
        files=[windows(data,out)]
        if not args.windows_only:
            files.append(linux(data,out))
        manifest=''.join(f'{sha(f)}  {f.name}\n' for f in files)
        (out/'SHA256SUMS').write_text(manifest)
        print(out,manifest,sep='\n')


if __name__=='__main__':
    main()
