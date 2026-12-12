'use strict';
const {ipcRenderer,webFrame}=require('electron');
if (window === window.top) {
  window.addEventListener('DOMContentLoaded',()=>{
    if(location.hostname!=='127.0.0.1' || location.protocol!=='http:')return;
    const header=document.querySelector('.vl-nav, .app > .top');
    if(!header)return;
    const root=document.documentElement;
    root.setAttribute('data-wc-window','normal');
    // 拖动区和窗控复用页面顶栏。CSS 限定在桌面页面，不改变浏览器与离线版。
    webFrame.insertCSS(`
      html[data-wc-window] { height:100%; background:linear-gradient(transparent,transparent); overflow:hidden; }
      html[data-wc-window] body {
        height:100%; min-height:0; margin:0; border-radius:var(--wc-radius,20px);
        overflow:auto; clip-path:inset(0 round var(--wc-radius,20px));
        scrollbar-width:thin; scrollbar-color:color-mix(in srgb,var(--ink-3) 35%,transparent) transparent;
        scroll-padding-top:72px;
      }
      html[data-wc-window=large] { --wc-radius:0px; }
      html[data-wc-window] body:has(>.app) { overflow:hidden; }
      html[data-wc-window] :is(.vl-nav, .app > .top) {
        --wc-tool:116px; position:relative; min-height:54px;
        app-region:drag; -webkit-app-region:drag; user-select:none;
        background:transparent; border:0; box-shadow:none;
      }
      html[data-wc-window] .vl-nav {
        position:sticky; top:0; z-index:12; padding:0 var(--wc-tool);
        background:var(--wc-sky);
      }
      html[data-wc-window] .vl-nav > div { padding-inline:0; }
      html[data-wc-window] .app > .top { padding-right:calc(var(--wc-tool) + 12px); }
      html[data-wc-window] :is(.vl-nav,.app > .top) :is(a,button,input,select,textarea,.crumbs,.wc-controls) {
        -webkit-app-region:no-drag; app-region:no-drag;
      }
      html[data-wc-window] .vl-nav [aria-current]::after { bottom:9px; height:2px; }
      html[data-wc-window] .wc-controls {
        position:absolute; top:50%; right:10px; transform:translateY(-50%);
        display:flex; gap:2px; align-items:center; color:var(--ink-2);
      }
      .wc-controls button {
        display:grid; place-items:center; width:33px; height:31px; border:0; border-radius:12px;
        padding:0; background:transparent; color:inherit; cursor:pointer;
        transition:background .16s,transform .16s,color .16s;
      }
      .wc-controls button:hover {background:#ffffff94; transform:translateY(-1px);color:var(--ink)}
      .wc-controls button:active {transform:scale(.91)}
      .wc-controls button:last-child:hover {background:#d94660;color:white}
      .wc-controls svg {width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}
      @media(max-width:1280px){html[data-wc-window] .vl-nav {padding-left:26px;padding-right:calc(var(--wc-tool) + 18px)}}
      @media(max-width:850px){html[data-wc-window] .vl-nav > div {gap:20px}html[data-wc-window] .vl-nav .vl-brand b{display:none}}
      @media(prefers-color-scheme:dark){
        .wc-controls button:hover {background:#ffffff22}
      }
    `);
    const group=document.createElement('section');
    group.className='wc-controls';
    group.setAttribute('aria-label','窗口操作');
    const restore='M6 5V3.5h10.5V14H15M3.5 6.5H13.5V16.5H3.5Z';
    const max='M4 4h12v12H4Z';
    for (const [action,text,d] of [['minimize','最小化','M3 10h14'],['maximize','最大化',max],['close','关闭窗口','M4 4l12 12M16 4 4 16']]){
      const btn=document.createElement('button');
      btn.type='button';btn.title=text;btn.setAttribute('aria-label',text);
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('viewBox','0 0 20 20');svg.setAttribute('aria-hidden','true');
      const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',d);
      svg.append(path);btn.append(svg);group.append(btn);
      btn.addEventListener('click',e=>{if(e.isTrusted)ipcRenderer.send('wc:control',action)});
      if(action==='maximize')ipcRenderer.on('wc:state',(_e,large)=>{
        root.setAttribute('data-wc-window',large?'large':'normal');
        btn.title=large?'还原窗口':text;btn.setAttribute('aria-label',btn.title);
        path.setAttribute('d',large?restore:max);
      });
    }
    header.append(group);
    document.addEventListener('click',async e=>{
      if (!e.isTrusted || !e.target.closest('#modal-body button[data-src-add]'))return;
      e.preventDefault();
      e.stopPropagation();
      try {
        const dir=await ipcRenderer.invoke('wc:directory');
        if(dir)window.dispatchEvent(new CustomEvent('wc:directory',{detail:dir}));
      } catch {
        window.dispatchEvent(new CustomEvent('wc:directory',{detail:''}));
      }
    },true);
    ipcRenderer.send('wc:mounted');
  },{once:true});
}
