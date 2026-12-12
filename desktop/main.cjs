'use strict';
// 桌面窗口只显示启动器选择的本机问弦，页面没有 Node 或任意 IPC 的访问权。
const { app, BrowserWindow, Menu, ipcMain, shell, screen } = require('electron');
const path = require('node:path');

const target = process.argv.at(-1);
const start = new URL(target);
if (start.protocol !== 'http:' || start.hostname !== '127.0.0.1' || !start.port || start.username || start.password)
  throw new Error('Invalid local page');
function local(url) {
  try {
    const u = new URL(url);
    return u.origin === start.origin && !u.username && !u.password && u.protocol === 'http:';
  } catch { return false; }
}
app.enableSandbox();
app.setName('WenChord');
app.setDesktopName('wenchord.desktop');
app.setPath('userData', path.join(app.getPath('appData'), 'WenChord'));
let ready=false, exiting=false;
function acknowledge() {
  if (!ready) {
    ready=true;
    process.stdout.write('WENCHORD_WINDOW_READY\n');
  }
}
function windowFor(url) {
  const {width,height}=screen.getPrimaryDisplay().workAreaSize;
  const win = new BrowserWindow({
    icon:path.join(__dirname,'icon.png'),
    title:'问弦 WenChord', show:false, frame:false, transparent:true, hasShadow:false,
    backgroundColor:'#00000000', autoHideMenuBar:true,
    width:Math.min(1580,Math.round(width*.88)), height:Math.min(1040,Math.round(height*.87)),
    minWidth:Math.min(width,760), minHeight:Math.min(height,510),
    webPreferences:{
      sandbox:true, contextIsolation:true, nodeIntegration:false, webSecurity:true,
      webviewTag:false, preload:path.join(__dirname,'preload.cjs'), partition:'persist:wenchord'
    }
  });
  const wc=win.webContents;
  wc.session.setPermissionRequestHandler((_wc,_permission,allow)=>allow(false));
  wc.session.setPermissionCheckHandler(()=>false);
  let location=url, closing=false, recovered=false;
  const remember=(event,next)=>{
    const u=event.url || next;
    if(local(u)) location=u;
  };
  wc.on('did-start-navigation',(event,next,_sameDocument,mainFrame)=>{
    const nextURL=event.url || next;
    if((event.isMainFrame ?? mainFrame) && local(nextURL))location=nextURL;
  });
  wc.on('did-navigate',remember);
  wc.on('did-navigate-in-page',(e,next,main)=>{ if(e.isMainFrame ?? main)remember(e,next); });
  const allowed=(event,next)=>{
    if(!local(event.url || next))event.preventDefault();
  };
  wc.on('will-navigate',allowed);
  wc.on('will-redirect',allowed);
  wc.setWindowOpenHandler(({url})=>{
    if(local(url)) windowFor(url);
    else if(/^https?:\/\//i.test(url)) shell.openExternal(url).catch(()=>{});
    return {action:'deny'};
  });
  wc.on('before-input-event',(e,keys)=>{
    if(keys.type!=='keyDown') return;
    const history=wc.navigationHistory;
    if(keys.alt && keys.key==='ArrowLeft' && history.canGoBack()) {e.preventDefault(); history.goBack();}
    if(keys.alt && keys.key==='ArrowRight' && history.canGoForward()) {e.preventDefault(); history.goForward();}
    if(keys.control && keys.key.toLowerCase()==='w'){e.preventDefault();win.close();}
    if(keys.control && keys.key.toLowerCase()==='r'){e.preventDefault();wc.reload();}
  });
  const sync=()=>{ if(!wc.isDestroyed())wc.send('wc:state',win.isMaximized() || win.isFullScreen()); };
  for(const type of ['maximize','unmaximize','enter-full-screen','leave-full-screen'])win.on(type,sync);
  const recover=()=>{
    if(recovered || exiting || closing || win.isDestroyed())return;
    recovered=true;
    // 首次就绪之前由启动器接管。切换项目后异常退出则保留出错的本机地址。
    const close=()=>{if(!win.isDestroyed())win.destroy();};
    if(ready && local(location)) {
      const dest=new URL(location);
      // 崩溃时只恢复页面，不重复发送开题问题和图片。
      for(const key of ['ask','img']) dest.searchParams.delete(key);
      shell.openExternal(dest.href).then(close,close);
    } else close();
  };
  wc.on('preload-error',recover);
  wc.on('render-process-gone',(_e,details)=>{if(details.reason!=='clean-exit')recover();});
  // 首屏和页内窗控都装好，才通知启动器。缺少任一项就不会误报无边框成功。
  let mounted=false, loaded=false;
  function present() {
    if(!mounted || !loaded || recovered || win.isDestroyed() || !local(wc.getURL()))return;
    sync();
    if(!win.isVisible() && !win.isMinimized())win.show();
    acknowledge();
  }
  wc.on('ipc-message',(event,channel)=>{
    if(channel!=='wc:mounted' || !event.senderFrame || event.senderFrame!==wc.mainFrame || !local(event.senderFrame.url)) return;
    mounted=true;
    present();
  });
  wc.on('did-finish-load',()=>{ loaded=true; present(); });
  win.on('closed',()=>{closing=true;});
  wc.on('will-prevent-unload',e=>{
    // 尊重学习页原有的中断提示。
    const {dialog}=require('electron');
    if(dialog.showMessageBoxSync(win,{type:'question',message:'正在回答的问题可能会中断，确定离开吗？',
      buttons:['继续学习','离开'],defaultId:0,cancelId:0})===1)e.preventDefault();
  });
  win.loadURL(url).catch(error=>{if(error.code!=='ERR_ABORTED')recover();});
}
ipcMain.handle('wc:directory', async event=>{
  const wc=event.sender;
  if(!event.senderFrame || event.senderFrame!==wc.mainFrame || !local(event.senderFrame.url)) return '';
  const win=BrowserWindow.fromWebContents(wc);
  if(!win || win.isDestroyed()) return '';
  const result=await require('electron').dialog.showOpenDialog(win,{
    title:'添加资料',properties:['openDirectory'],buttonLabel:'添加文件夹'
  });
  return result.canceled?'':result.filePaths[0] || '';
});
ipcMain.on('wc:control',(event,action)=>{
  const wc=event.sender;
  if(!event.senderFrame || event.senderFrame!==wc.mainFrame || !local(event.senderFrame.url))return;
  const win=BrowserWindow.fromWebContents(wc);
  if(!win || win.isDestroyed())return;
  if(action==='minimize')win.minimize();
  if(action==='maximize')win.isMaximized()?win.unmaximize():win.maximize();
  if(action==='close')win.close();
});
app.on('before-quit',()=>{exiting=true;});
app.on('window-all-closed',()=>app.quit());
app.whenReady().then(()=>{Menu.setApplicationMenu(null);windowFor(target);});
