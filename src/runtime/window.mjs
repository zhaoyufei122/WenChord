import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { sourceFile } from './resources.mjs';

// 不改浏览器的全局设置。找不到独立窗口入口时，仍可在默认浏览器使用。
export function windowBrowser(platform=process.platform, env=process.env, exists=fs.existsSync) {
  if (env.WENCHORD_BROWSER==='1') return '';
  const paths=[];
  if (platform==='linux') paths.push('/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/microsoft-edge','/snap/bin/chromium');
  if (platform==='win32') {
    for (const dir of [env['ProgramFiles(x86)'],env.ProgramFiles,env.LOCALAPPDATA]) {
      if (!dir || !path.win32.isAbsolute(dir)) continue;
      paths.push(path.win32.join(dir,'Microsoft','Edge','Application','msedge.exe'),
                 path.win32.join(dir,'Google','Chrome','Application','chrome.exe'));
    }
  }
  return paths.find(exists)||'';
}

export function systemSandbox(stat=fs.statSync) {
  for (const file of ['/opt/google/chrome/chrome-sandbox','/usr/lib/chromium/chrome-sandbox','/usr/local/sbin/chrome-devel-sandbox']) {
    try {
      const s=stat(file);
      if(s.isFile() && s.uid===0 && (s.mode & 0o4777)===0o4755) return file;
    } catch { /* 未安装这个浏览器 */ }
  }
  return '';
}

// Linux 仅在首屏载入后算作启动成功。没有图形会话、缺少系统组件或启动失败时沿用浏览器入口。
export function openLinuxWindow(url, { platform=process.platform, env=process.env, launch=spawn, timeout=12000 }={}) {
  if (platform!=='linux' || env.WENCHORD_BROWSER==='1' || env.WENCHORD_WINDOW==='chrome' ||
      (!env.DISPLAY && !env.WAYLAND_DISPLAY)) return Promise.resolve(false);
  const program=env.WENCHORD_ELECTRON || '/usr/bin/electron';
  const shell = sourceFile('desktop');
  if (!path.isAbsolute(program) || !fs.existsSync(path.join(shell,'main.cjs'))) return Promise.resolve(false);
  const childEnv={...env};
  // 用户目录解压的 Electron 可以复用系统 Chromium 提供的沙箱。只对该子进程设置。
  if (!fs.existsSync(path.join(path.dirname(program),'chrome-sandbox'))) {
    const helper=systemSandbox();
    if (helper) childEnv.CHROME_DEVEL_SANDBOX=helper;
  }
  for (const key of ['ELECTRON_RUN_AS_NODE','NODE_OPTIONS','WENCHORD_API_KEY','VIBE_LEARNING_API_KEY']) delete childEnv[key];
  return new Promise(resolve=>{
    let child;
    try {
      child=launch(program,[shell,url],{detached:true,env:childEnv,stdio:['ignore','pipe','ignore']});
    } catch { resolve(false); return; }
    let finished=false;
    const finish=ok=>{
      if (finished) return;
      finished=true;
      clearTimeout(timer);
      child.stdout.destroy();
      child.unref();
      resolve(ok);
    };
    const timer=setTimeout(()=>{child.kill();finish(false);},timeout);
    let output='';
    child.stdout.once('error',()=>finish(false));
    child.stdout.setEncoding('utf8');
    child.stdout.on('data',part=>{
      output=(output+part).slice(-1024);
      if (output.split('\n').includes('WENCHORD_WINDOW_READY')) finish(true);
    });
    child.once('error',()=>finish(false));
    child.once('close',()=>finish(false));
  });
}

export async function openWindow(url) {
  if (await openLinuxWindow(url)) {
    console.log('已打开问弦无边框窗口。');
    return;
  }
  if (process.platform==='linux' && process.env.WENCHORD_ELECTRON && process.env.WENCHORD_WINDOW!=='chrome' && process.env.WENCHORD_BROWSER!=='1')
    console.log('桌面窗口未能启动，正在用浏览器打开问弦。');
  const program=windowBrowser();
  if(program) {
    const launched=await new Promise(resolve=>{
      const child=spawn(program,['--app='+url],{detached:true,stdio:'ignore'});
      // 浏览器可能把请求交给已打开的进程并立即退出，也可能一直运行。
      const timer=setTimeout(()=>resolve(true),950);
      child.once('error',()=>{clearTimeout(timer);resolve(false);});
      child.once('exit',code=>{clearTimeout(timer);resolve(code===0);});
      child.unref();
    });
    if(launched) return;
  }
  const failed=error=>{if(error) console.error('请用浏览器打开 '+url);};
  if (process.platform==='win32') execFile(path.join(process.env.SystemRoot,'System32','rundll32.exe'),['url.dll,FileProtocolHandler',url],{windowsHide:true},failed);
  else execFile(process.platform==='darwin'?'open':'xdg-open',[url],failed);
}
