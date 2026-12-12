import {test} from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {openLinuxWindow,systemSandbox} from '../src/runtime/window.mjs';

const url='http://127.0.0.1:4186/lesson-1/';
const env={WAYLAND_DISPLAY:'wayland-1',WENCHORD_ELECTRON:'/opt/wenchord/runtime/electron',WENCHORD_API_KEY:'mock-only'};
function fake(start) {
  const child=Object.assign(new EventEmitter(),{
    stdout:new PassThrough(),
    kill(){this.killed=true;},
    unref(){this.released=true;}
  });
  function launch(program,args,opts){
    assert.equal(program,env.WENCHORD_ELECTRON);
    assert.equal(opts.env.WENCHORD_API_KEY,undefined);
    assert.ok(args[0].endsWith('/src/desktop'));
    assert.equal(args.length,2);
    assert.equal(args.at(-1),url);
    assert.equal(opts.detached,true);
    queueMicrotask(()=>start(child));
    return child;
  }
  return {child,result:openLinuxWindow(url,{platform:'linux',env,launch,timeout:100})};
}

test('仅 Linux 图形会话尝试新外框，尊重原窗口和默认浏览器选项',async()=>{
  for(const [platform,overrides] of [
    ['linux',{}],['linux',{...env,WENCHORD_BROWSER:'1'}],['linux',{...env,WENCHORD_WINDOW:'chrome'}],
    ['win32',env],['darwin',env]
  ]){
    assert.equal(await openLinuxWindow(url,{platform,env:overrides,launch:()=>assert.fail()}),false);
  }
});
test('等到首屏成功通知，再让窗口独立运行',async()=>{
  const {child,result}=fake(c=>{
    c.stdout.write('Info\nWENCHORD_WIN');
    c.stdout.write('DOW_READY\n');
  });
  assert.equal(await result,true);
  assert.equal(child.released,true);
  assert.ok(!child.killed);
});
test('缺依赖、进程提前结束或未能载入页面时保留浏览器回退入口',async()=>{
  for(const fail of [c=>c.emit('error',new Error('missing')),c=>c.emit('close',1),c=>c.stdout.write('loading\n')]){
    const {child,result}=fake(fail);
    assert.equal(await result,false);
    assert.ok(child.released);
    assert.ok(child.stdout.destroyed);
  }
});

const script=name=>fs.readFileSync(new URL('../src/desktop/'+name+'.cjs',import.meta.url),'utf8');
function shell() {
  const opened=[], notifications=[], windows=[];
  const app=Object.assign(new EventEmitter(),{
    enableSandbox(){this.sandbox=true;},setName(){},setDesktopName(name){this.desktopName=name;},setPath(){},getPath(){return '/tmp';},
    whenReady:()=>({then:f=>f()})
  });
  class BrowserWindow extends EventEmitter {
    static fromWebContents(wc){return windows.find(w=>w.webContents===wc);}
    constructor(opts) {
      super();
      this.options=opts;
      this.webContents=Object.assign(new EventEmitter(),{
        session:{setPermissionRequestHandler(){},setPermissionCheckHandler(){}},
        mainFrame:{url},setWindowOpenHandler(fn){this.open=fn;},
        isDestroyed:()=>false,getURL:()=>url,send(){}
      });
      windows.push(this);
    }
    show(){this.visible=true;}
    isVisible(){return !!this.visible;}
    isDestroyed(){return !!this.destroyed;}
    isMaximized(){return !!this.large;}
    isFullScreen(){return false;}
    isMinimized(){return false;}
    maximize(){this.large=true;}
    unmaximize(){this.large=false;}
    destroy(){this.destroyed=true;}
    async loadURL(target){this.target=target;}
  }
  const ipcMain=new EventEmitter();
  ipcMain.handle=(name,fn)=>{ipcMain[name]=fn;};
  const electron={app,BrowserWindow,dialog:{showOpenDialog:async()=>({filePaths:['/test']})},Menu:{setApplicationMenu(){}},ipcMain,
    screen:{getPrimaryDisplay:()=>({workAreaSize:{width:1400,height:900}})},
    shell:{openExternal:async dest=>opened.push(dest)}};
  vm.runInNewContext(script('main'),{__dirname:'/app/src/desktop',URL,
    process:{argv:['runtime','app',url],stdout:{write:s=>notifications.push(s)}},
    require:s=>s==='node:path'?path:electron});
  return {app,win:windows[0],wc:windows[0].webContents,opened,notifications,ipcMain};
}

test('Linux 独立窗口指定问弦的图标与桌面标识',()=>{
  const {app,win}=shell();
  const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url));
  assert.equal(app.desktopName,'wenchord.desktop');
  assert.equal(JSON.parse(read('src/desktop/package.json')).desktopName,app.desktopName);
  assert.equal(win.options.icon,path.join('/app/src/desktop','icon.png'));
  const png=read('src/desktop/icon.png');
  assert.equal(png.readUInt32BE(0),0x89504e47);
  assert.equal(png.readUInt32BE(16),256);
  assert.equal(png.readUInt32BE(20),256);
});
test('单层无框窗口只接受本机主页面的窗口控制，外部链接单独打开',()=>{
  const {app,win,wc,opened,notifications,ipcMain}=shell();
  assert.equal(win.options.frame,false);
  assert.equal(win.options.transparent,true);
  assert.ok(app.sandbox && win.options.webPreferences.sandbox);
  assert.ok(win.options.webPreferences.contextIsolation && !win.options.webPreferences.nodeIntegration);
  assert.equal(notifications.length,0);
  wc.emit('did-finish-load');
  assert.equal(notifications.length,0);
  wc.emit('ipc-message',{senderFrame:wc.mainFrame},'wc:mounted');
  assert.equal(win.visible,true);
  assert.deepEqual(notifications,['WENCHORD_WINDOW_READY\n']);
  const ev={url:'http://127.0.0.1:3333/',preventDefault(){this.blocked=true;}};
  wc.emit('will-navigate',ev);
  assert.ok(ev.blocked);
  assert.equal(wc.open({url:'file:///local'}).action,'deny');
  assert.equal(wc.open({url:'https://example.org/'}).action,'deny');
  assert.deepEqual(opened,['https://example.org/']);
  const control=frame=>ipcMain.emit('wc:control',{sender:wc,senderFrame:frame},'maximize');
  control({url});
  assert.ok(!win.large);
  control(wc.mainFrame);
  assert.ok(win.large);
  control(wc.mainFrame);
  assert.ok(!win.large);
});

test('切换项目途中渲染进程崩溃只接管一次，恢复位置且不重发问题',async()=>{
  const {win,wc,opened}=shell();
  wc.emit('ipc-message',{senderFrame:wc.mainFrame},'wc:mounted');
  wc.emit('did-finish-load');
  wc.emit('did-start-navigation',{url:new URL('/p/?ask=abc&img=x#q=b',url).href,isMainFrame:true});
  wc.emit('did-start-navigation',{url:'https://example.org/',isMainFrame:true});
  wc.emit('render-process-gone',{},{reason:'crashed'});
  wc.emit('preload-error');
  await Promise.resolve();
  assert.ok(win.destroyed);
  assert.deepEqual(opened,[new URL('/p/#q=b',url).href]);
  const before=shell();
  before.wc.emit('preload-error');
  assert.ok(before.win.destroyed);
  assert.deepEqual(before.opened,[]);
  assert.deepEqual(before.notifications,[]);
});

test('窗口按钮只装到原来的顶栏，可还原，不向页面暴露控制接口',()=>{
  function node(){return {children:[],append(el){this.children.push(el);},setAttribute(k,v){this[k]=v;},addEventListener(k,f){this[k]=f;}};}
  const header=node(),root=node(),events=new EventEmitter(),sent=[];
  let css='';
  events.send=(...args)=>sent.push(args);
  const window={addEventListener(type,fn){if(type==='DOMContentLoaded')fn();}};
  window.top=window;
  vm.runInNewContext(script('preload'),{
    window,process:{isMainFrame:true},location:new URL(url),
    document:{addEventListener(){},querySelector:s=>s.includes('.app > .top')?header:null,documentElement:root,createElement:node,createElementNS:node},
    require:()=>({ipcRenderer:events,webFrame:{insertCSS:s=>{css=s;}}})
  });
  assert.equal(header.children.length,1);
  const group=header.children[0];
  assert.deepEqual(group.children.map(b=>b.title),['最小化','最大化','关闭窗口']);
  events.emit('wc:state',{},true);
  assert.equal(root['data-wc-window'],'large');
  assert.equal(group.children[1].title,'还原窗口');
  group.children[1].click({isTrusted:true});
  group.children[2].click({isTrusted:false});
  assert.deepEqual(sent,[['wc:mounted'],['wc:control','maximize']]);
  assert.match(css,/app-region:drag/);
  assert.match(css,/app-region:no-drag/);
  assert.doesNotMatch(css,/border:\s*1px/);
});
test('只选择系统管理的 Chromium 沙箱，不改变权限',()=>{
  const stat=(uid,mode)=>()=>({isFile:()=>true,uid,mode});
  assert.equal(systemSandbox(stat(0,0o104755)),'/opt/google/chrome/chrome-sandbox');
  for(const args of [[1000,0o4755],[0,0o755],[0,0o4777]]) assert.equal(systemSandbox(stat(...args)),'');
});
test('仅本机主页面可以请求系统文件夹选择器',async()=>{
  const {wc,ipcMain}=shell();
  const pick=ipcMain['wc:directory'];
  assert.equal(await pick({sender:wc,senderFrame:{url}}),'');
  assert.equal(await pick({sender:wc,senderFrame:wc.mainFrame}),'/test');
});
