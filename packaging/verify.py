#!/usr/bin/env python3
"""从 Windows 文件表和 Linux 安装包分别还原应用，用相同测试检查两个成品。"""
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile

sys.dont_write_bytecode=True
from release import REPO, VERSION, WINDOWS_HASH, sources, sha


def unpack_exe(exe, dest, expected):
    binary=exe.read_bytes()
    start=struct.unpack_from('<I',binary,60)[0]
    assert binary[start:start+4]==b'PE\0\0'
    arch,n=struct.unpack_from('<HH',binary,start+4)
    assert arch==0x8664
    opt=start+24
    assert struct.unpack_from('<H',binary,opt+68)[0]==2  # Windows GUI
    base=struct.unpack_from('<Q',binary,opt+24)[0]
    first=opt+struct.unpack_from('<H',binary,start+20)[0]
    sections={}
    for i in range(n):
        name,size,rva,_,ptr=struct.unpack_from('<8sIIII',binary,first+i*40)
        sections[name.rstrip(b'\0')]=(base+rva,binary[ptr:ptr+size])
    assert b'.rsrc' in sections and bytes.fromhex(WINDOWS_HASH) in binary
    assert '" "."'.encode('utf-16le') in binary
    ro,strings=sections[b'.rdata']
    _,table=sections[b'.data']
    blob=b''.join(expected[k] for k in sorted(expected))
    payload=strings.index(blob)
    assert strings.count(blob)==1
    def wide(ptr):
        at=ptr-ro
        assert 0<=at<len(strings)
        end=at
        while strings[end:end+2]!=b'\0\0':
            end+=2
            assert end<len(strings)
        return strings[at:end].decode('utf-16le').replace('\\','/')
    start=next(i for i in range(0,len(table)-15,8)
               if struct.unpack_from('<II',table,i+8)==(0,len(expected[sorted(expected)[0]])))
    offset=0
    for i,name in enumerate(sorted(expected)):
        address,index,length=struct.unpack_from('<QII',table,start+16*i)
        assert wide(address)==name and index==offset and length==len(expected[name]), name
        file=dest/name
        file.parent.mkdir(exist_ok=True,parents=True)
        file.write_bytes(strings[payload+offset:payload+offset+length])
        offset+=length
    print(f'Windows GUI x64 资源、导入数据和 {len(expected)} 项内置文件通过检查。',flush=True)


def verify(out):
    exe=out/f'WenChord-{VERSION}-Windows-x64.exe'
    deb=out/f'WenChord-{VERSION}-Linux-amd64.deb'
    expected_sums=''.join(f'{sha(x)}  {x.name}\n' for x in [exe,deb])
    assert (out/'SHA256SUMS').read_text()==expected_sums
    with tempfile.TemporaryDirectory(prefix='问弦 发布检查 ') as folder:
        dest=Path(folder)
        subprocess.run(['dpkg-deb','--extract',deb,dest],check=True)
        app=dest/'opt/wenchord'
        node=app/'node'
        subprocess.run([node,'--version'],check=True)
        subprocess.run(['desktop-file-validate',dest/'usr/share/applications/wenchord.desktop'],check=True)
        assert (dest/'usr/share/icons/hicolor/256x256/apps/wenchord.png').read_bytes()==(app/'src/desktop/icon.png').read_bytes()
        assert 'exec /opt/wenchord/node /opt/wenchord "$@"' in (dest/'usr/bin/wenchord').read_text()
        assert 'StartupWMClass=wenchord' in (dest/'usr/share/applications/wenchord.desktop').read_text().splitlines()
        subprocess.run(['sh','-n',dest/'usr/bin/wenchord'],check=True)
        os.chdir(app)
        # 从 Linux 运行时读取配套的许可证，其他内容必须与本次源码清单一致。
        data=sources()
        data['NODE-LICENSE.txt']=(app/'NODE-LICENSE.txt').read_bytes()
        win=dest/'Windows 安装目录'
        unpack_exe(exe,win,data)
        for folder in [app,win]:
            installed={f.relative_to(folder).as_posix():f.read_bytes() for f in folder.rglob('*') if f.is_file() and f!=node}
            if folder==app:
                for name in ('src/desktop/main.cjs','src/desktop/preload.cjs','src/desktop/package.json','src/desktop/icon.png'):
                    assert installed.pop(name)==(REPO/name).read_bytes()
            assert data==installed
            # 用独立的工作目录启动发行目录，避免错误地从源码树读取入口或资源。
            env={**os.environ,'WC_TEST_APP':str(folder),'WENCHORD_HOME':str(dest/'empty')}
            assert subprocess.check_output([node,folder,'--version'],cwd=dest,env=env,text=True).strip()==VERSION
            subprocess.run([node,REPO/'test/connections.test.mjs'],env=env,check=True,cwd=folder)
    print('两端共用文件一致，Linux 窗口文件与源码一致。Windows 还需要真机验证首次启动。')


if __name__=='__main__':
    verify(Path(sys.argv[1]).resolve() if len(sys.argv)>1 else REPO/'local/releases'/('v'+VERSION)/'share')
