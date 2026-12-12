import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import vm from 'node:vm';
import {Readable} from 'node:stream';
import {EventEmitter} from 'node:events';
const appFile = file => process.env.WC_TEST_APP
  ? pathToFileURL(path.join(process.env.WC_TEST_APP,'src',file))
  : new URL('../src/'+file,import.meta.url);
const {createConnections,startTextClient}=await import(appFile('ai/providers.mjs'));
const {configureClaudeProxy,readWindowsProxy}=await import(appFile('ai/claude-proxy.mjs'));

const tmp=t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'问弦 试用-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  return root;
};
const credentials={action:'add',label:'课后练习',baseUrl:'https://example.org/v1',model:'math',key:'fake-key-never-echo'};
const desktop = {
  mode:"'manual'", 'https.host':"'127.0.0.1'", 'https.port':'8123',
  'http.host':"'localhost'", 'http.port':'8124', 'ignore-hosts':"['localhost', '::1', '*.example.org']"
};
const readDesktop = (overrides={}) => key => ({...desktop,...overrides})[key];

test('Windows 双击启动时只读当前用户的手动代理，区分 HTTP、HTTPS 和直连地址', async()=>{
  const values={
    ProxyEnable:'REG_DWORD    0x1',
    ProxyServer:'REG_SZ    http=proxy.example.org:80;https=127.0.0.1:18442;socks=localhost:1080',
    ProxyOverride:'REG_SZ    <local>;*.example.org;10.0.0.1'
  };
  const seen=[];
  const read=key=>readWindowsProxy(key,'C:\\Windows',async(program,args,opts)=>{
    assert.equal(program,'C:\\Windows\\System32\\reg.exe');
    assert.deepEqual(args,['query','HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings','/v',key]);
    assert.equal(opts.windowsHide,true);
    assert.ok(!opts.shell && opts.timeout>0);
    seen.push(key);
    return {stdout:'\r\nHKEY_CURRENT_USER\\...\r\n    '+key+'    '+values[key]+'\r\n\r\n'};
  });
  const env={No_Proxy:'dev.example.org'};
  assert.equal(await configureClaudeProxy(env,'win32',read),'system');
  assert.deepEqual(seen,['ProxyEnable','ProxyServer','ProxyOverride']);
  assert.equal(env.HTTP_PROXY,'http://proxy.example.org:80');
  assert.equal(env.HTTPS_PROXY,'http://127.0.0.1:18442');
  assert.equal(env.No_Proxy,'localhost,127.0.0.1,::1,dev.example.org,*.example.org,10.0.0.1');
  assert.equal(Object.keys(env).length,3);
});

test('Windows 支持单一代理、IPv6 和缺省例外列表，保留手动设定的环境变量',async()=>{
  for(const [server,expected] of [['localhost:8081','http://localhost:8081'],['https=https://[::1]:443','https://[::1]:443']]){
    const env={};
    const read=key=>{
      if(key==='ProxyOverride') throw Object.assign(new Error('missing'),{code:1});
      return key==='ProxyEnable'?'0x1':server;
    };
    assert.equal(await configureClaudeProxy(env,'win32',read),'system');
    assert.equal(env.HTTPS_PROXY,expected);
    assert.ok(env.NO_PROXY.includes('127.0.0.1'));
  }
  const env={Https_Proxy:'http://manual.example.org:8080'};
  let reads=0;
  assert.equal(await configureClaudeProxy(env,'win32',()=>{reads++;}),'environment');
  assert.equal(reads,0);
  assert.deepEqual(env,{Https_Proxy:'http://manual.example.org:8080'});
});

test('Windows 关闭代理、仅配置其他协议或地址异常时，不添加代理也不执行脚本',async()=>{
  for(const value of ['','socks=localhost:1080','http=localhost:8080','socks5://127.0.0.1:1080',
    'http://user:password@host:3128','https://invalid.example.org/proxy.pac','host:99999','host:0','host:8080&bad']){
    const env={};
    assert.equal(await configureClaudeProxy(env,'win32',k=>k==='ProxyEnable'?'1':value),'none');
    assert.deepEqual(env,{});
  }
  const keys=[];
  assert.equal(await configureClaudeProxy({},'win32',k=>{keys.push(k);return '0x0';}),'none');
  assert.deepEqual(keys,['ProxyEnable']);
  assert.equal(await configureClaudeProxy({},'win32',()=>{throw new Error('denied');}),'none');
});

test('桌面启动 Claude 时补上系统手动代理，保留本机和用户指定的直连地址',async()=>{
  const env={no_proxy:'intranet'};
  assert.equal(await configureClaudeProxy(env,'linux',readDesktop()),'system');
  assert.equal(env.HTTPS_PROXY,'http://127.0.0.1:8123');
  assert.equal(env.https_proxy,env.HTTPS_PROXY);
  assert.equal(env.HTTP_PROXY,'http://localhost:8124');
  assert.equal(env.http_proxy,env.HTTP_PROXY);
  assert.equal(env.no_proxy,env.NO_PROXY);
  for(const host of ['localhost','::1','127.0.0.1','intranet','*.example.org']) assert.ok(env.no_proxy.split(',').includes(host));
  const httpOnly={};
  assert.equal(await configureClaudeProxy(httpOnly,'linux',readDesktop({'https.host':"''",'https.port':'0'})),'system');
  assert.equal(httpOnly.HTTPS_PROXY,'http://localhost:8124');
});

test('不覆盖 Claude 的终端代理，在其他平台、无手动代理或设置不可读时保持原样',async()=>{
  let reads=0;
  const unavailable=()=>{reads++;throw new Error('unavailable');};
  for(const key of ['http_proxy','HTTP_PROXY','HTTPS_PROXY','https_proxy']){
    const original={[key]:'http://proxy.example.org:8000',NO_PROXY:'example.org'};
    const env={...original};
    assert.equal(await configureClaudeProxy(env,'linux',unavailable),'environment');
    assert.deepEqual(env,original);
  }
  for(const platform of ['freebsd','darwin']) assert.equal(await configureClaudeProxy({},platform,unavailable),'none');
  assert.equal(reads,0);
  for(const read of [unavailable, readDesktop({mode:"'none'"}), readDesktop({mode:"'auto'"}),
    readDesktop({'https.host':"'user:pass@host'",'http.port':'0'}),readDesktop({'https.port':'70000','http.port':'0'})]){
    const env={};
    assert.equal(await configureClaudeProxy(env,'linux',read),'none');
    assert.deepEqual(env,{});
  }
});

test('连接测试将桌面代理传给 Claude 子进程，不暴露地址或修改学习目录',{
  skip:process.platform!=='linux' || !fs.existsSync('/usr/bin/gsettings') ||
    !fs.existsSync('/usr/share/glib-2.0/schemas/org.gnome.system.proxy.gschema.xml')
},async t=>{
  const dir=tmp(t),root=path.join(dir,'data'),keyfile=path.join(dir,'glib-2.0/settings/keyfile');
  fs.mkdirSync(root);
  fs.mkdirSync(path.dirname(keyfile),{recursive:true});
  const setPort=port=>fs.writeFileSync(keyfile,"[system/proxy]\nmode='manual'\n[system/proxy/https]\nhost='127.0.0.1'\nport="+port+"\n");
  setPort(18182);
  fs.writeFileSync(path.join(dir,'claude'),[
    '#!/bin/sh',
    'test "$HTTPS_PROXY" = "http://127.0.0.1:18182" && test "$https_proxy" = "$HTTPS_PROXY" && test -z "$WENCHORD_API_KEY" || {',
    '  echo \'{"type":"result","is_error":true,"result":"ECONNREFUSED"}\'; exit 1',
    '}',
    'echo \'{"type":"result","subtype":"success","result":"OK"}\''
  ].join('\n'),{mode:0o700});
  const original=process.env;
  t.after(()=>{process.env=original;});
  const url=appFile('runtime/server.mjs');
  url.search='proxy-test';
  process.env={HOME:dir,PATH:dir,GSETTINGS_BACKEND:'keyfile',XDG_CONFIG_HOME:dir,
    WENCHORD_HOME:root,WENCHORD_PORT:'4119',WENCHORD_API_KEY:'fake-key-never-echo'};
  const {handle}=await import(url);
  async function check(){
    const req=Object.assign(Readable.from([Buffer.from('{"action":"select","id":"claude","test":true}')]),
      {url:'/api/connections',method:'POST',headers:{host:'127.0.0.1:4119',origin:'http://127.0.0.1:4119','content-type':'application/json'}});
    let result;
    const res=Object.assign(new EventEmitter(),{writeHead(status){assert.equal(status,200);},end(value){result=JSON.parse(value);}});
    await handle(req,res);
    return result;
  }
  assert.deepEqual(await check(),{ok:true,proxySource:'system'});
  setPort(18183);
  assert.deepEqual(await check(),{ok:false,error:'network',proxySource:'system'});
  assert.equal(process.env.HTTPS_PROXY,undefined);
  assert.deepEqual(fs.readdirSync(root),[]);
});

test('密钥只绑定一个连接，重启不自动改用别的账号，网页登录不能添加执行命令',()=>{
  let disk;
  function open(){return createConnections({settings:{},env:{},saved:disk,persist:value=>disk=value,client:()=>null});}
  const c=open();
  assert.equal(c.ui().ready,false);
  const a=c.change(credentials);
  assert.equal(c.get(a.id).key,credentials.key);
  assert.equal(c.get(a.id).endpoint,credentials.baseUrl+'/chat/completions');
  assert.ok(!JSON.stringify([disk,c.list(),a]).includes(credentials.key));
  assert.throws(()=>c.change({...credentials,baseUrl:'https://user:secret@example.org'}),/HTTPS/);
  assert.throws(()=>c.change({action:'select',id:'script-arbitrary',program:'sh'}));
  assert.throws(()=>c.change({action:'select',id:'codex'}),/安装/);
  assert.throws(()=>c.change({...credentials,baseUrl:'https://example.org/v1?key=abcd'}));
  const d=open();
  assert.equal(d.ui().ready,false);
  assert.equal(d.get(a.id).key,'');
  assert.throws(()=>d.change({action:'select',id:a.id}),/密钥/);
  d.change({action:'select',id:a.id,key:'replaced',baseUrl:'https://different.example.org'});
  assert.equal(d.get(a.id).key,'replaced');
  assert.equal(d.get(a.id).endpoint,c.get(a.id).endpoint);
  const b=d.change({...credentials,baseUrl:'http://localhost:11434/v1',key:''});
  assert.equal(d.get(b.id).key,'');
  d.change({action:'remove',id:b.id});
  assert.equal(d.ui().ready,false);
  assert.equal(d.get(b.id),undefined);
  assert.equal(d.get(a.id).key,'replaced');
});

test('账号调用与本机脚本使用独立进程，标准输入保留中文，单独取消',async t=>{
  const dir=tmp(t);
  const stub=path.join(dir,'登录 客户端.mjs');
  fs.writeFileSync(stub,[
    "import fs from 'node:fs';",
    "const content=fs.readFileSync(0,'utf8');",
    "if(process.env.WENCHORD_API_KEY || process.env.VIBE_LEARNING_API_KEY)process.exit(5);",
    "if(content.endsWith('等待'))setTimeout(()=>{},5000);",
    "else fs.writeFileSync(1,JSON.stringify({content,args:process.argv.slice(2)}));",
  ].join('\n'));
  const cli={program:process.execPath,args:[stub]};
  const c=createConnections({settings:{provider:'codex',scripts:[{id:'a',name:'本机脚本',...cli}]},env:{},client:()=>cli,persist:()=>{}});
  assert.equal(c.get().kind,'codex');
  const one=startTextClient(c.get('script-a'),{system:'测试',prompt:'等待'},String);
  const two=startTextClient(c.get('codex'),{system:'测试',prompt:'讲讲斜率'},String);
  one.kill();
  assert.equal((await one.done).error,'cancelled');
  const r=JSON.parse((await two.done).text);
  assert.match(r.content,/讲讲斜率/);
  assert.ok(r.args.includes('read-only'));
  assert.equal(r.args.at(-1),'-');
  const three=startTextClient(c.get('script-a'),{system:'测试',prompt:'一条消息'},String);
  assert.match((await three.done).text,/一条消息/);
});

test('从空目录启动，测试连接不建档，切换模型后两个在途请求独立返回',async t=>{
  const root=tmp(t), originalEnv={...process.env}, originalFetch=globalThis.fetch;
  t.after(()=>{process.env=originalEnv;globalThis.fetch=originalFetch;});
  for(const k of Object.keys(process.env)) if(/^(WENCHORD|VIBE_LEARNING)_/.test(k)) delete process.env[k];
  process.env.WENCHORD_HOME=root;
  process.env.WENCHORD_PORT='4199';
  const server=appFile('runtime/server.mjs');
  const {handle}=await import(server);
  const {windowBrowser}=await import(new URL('window.mjs',server));
  const edge='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  assert.equal(windowBrowser('win32',{'ProgramFiles(x86)':'C:\\Program Files (x86)'},file=>file===edge),edge);
  assert.equal(windowBrowser('linux',{},file=>file.endsWith('/chromium')),'/usr/bin/chromium');
  assert.equal(windowBrowser('linux',{WENCHORD_BROWSER:'1'},()=>true),'');
  assert.equal(windowBrowser('win32',{ProgramFiles:'relative'},()=>true),'');
  const host='127.0.0.1:4199',same='http://'+host;
  async function api(url,body,origin=same) {
    const req=Object.assign(Readable.from([Buffer.from(JSON.stringify(body??{}))]),{url,method:body?'POST':'GET',headers:{host,origin,'content-type':'application/json'}});
    let status,output='';
    const res=Object.assign(new EventEmitter(),{writeHead(code){status=code;},write(chunk){output+=chunk;},end(chunk=''){output+=chunk;}});
    await handle(req,res);
    return {status,output,get json(){return JSON.parse(output);}};
  }
  const home=(await api('/')).output;
  for(const page of [home,(await api('/_me/')).output,(await api('/_demo/')).output]){
    for(const s of page.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(s[1]);
  }
  assert.match(home,/wc-form/);
  assert.match(home,/data-ready="false"/);
  assert.match((await api('/_demo/')).output,/梯度下降/);
  assert.equal((await api('/api/new',{q:'abc'})).status,409);
  const endpoint='/api/connections';
  assert.equal((await api(endpoint,credentials,'https://example.org')).status,403);
  let prompt;
  globalThis.fetch=async(u,opts)=>{
    prompt=JSON.parse(opts.body).messages[1].content;
    return Response.json({choices:[{message:{content:prompt.includes('连接测试')?'OK':'{"title":"函数"}'}}]});
  };
  assert.equal((await api(endpoint,{...credentials,test:true})).json.ok,true);
  assert.match(prompt,/连接测试/);
  assert.deepEqual(fs.readdirSync(root),[]);
  const {ui:a,spec}= (await api(endpoint,credentials)).json;
  assert.match(spec,/^# 回答格式/);
  assert.doesNotMatch(spec,/用 Write 写到/);
  const {slug}= (await api('/api/new',{q:'函数',connection:a.id})).json;
  const pending=[];
  globalThis.fetch=(u,opts)=>new Promise(resolve=>pending.push({u,opts,
    respond:content=>resolve(Response.json({choices:[{message:{content}}]}))}));
  const ask=connection=>api('/'+slug+'/api/ask',{connection,turns:[{content:'问'}]});
  const first=ask(a.id);
  await new Promise(setImmediate);
  const b=(await api(endpoint,{...credentials,baseUrl:'http://127.0.0.1:11434/v1',key:'',model:'local'})).json.ui;
  const second=ask(b.id);
  await new Promise(setImmediate);
  assert.equal(pending.length,2);
  assert.equal(pending[0].opts.headers.Authorization,'Bearer '+credentials.key);
  assert.equal(pending[1].opts.headers.Authorization,undefined);
  assert.equal(JSON.parse(pending[1].opts.body).model,'local');
  pending[1].respond('解释');
  assert.match((await second).output,/解释/);
  assert.equal(pending[0].opts.signal.aborted,false);
  pending[0].respond('题目');
  assert.match((await first).output,/题目/);
  for(const url of ['/','/'+slug+'/',endpoint,'/__vl']) assert.ok(!(await api(url)).output.includes(credentials.key));
  assert.ok(!fs.readFileSync(path.join(root,'connections.json'),'utf8').includes(credentials.key));
  assert.equal((await ask('unknown')).status,409);
  // 使用指定连接重新整理旧档案。两个平台打包时也会实际走一遍这套接口。
  const original={schema:1,summary:'不可外发的小结',concepts:[
    {id:'node1',name:'视觉编码器',level:4,area:'机器人',gaps:['私密反馈']},
    {id:'node2',name:'动作头',level:3,area:'机器人',manualPath:['机器人','控制']},
  ]};
  const file=path.join(root,'progress.json');
  fs.writeFileSync(file,JSON.stringify(original));
  globalThis.fetch=async(url,opts)=>{
    const req=JSON.parse(opts.body);
    prompt=req.messages[1].content;
    assert.equal(opts.headers.Authorization,'Bearer '+credentials.key);
    assert.equal(req.model,'math');
    return Response.json({choices:[{message:{content:'{"groups":[{"path":["机器人","VLA","模型结构"],"items":[1,2]}]}'}}]});
  };
  const pathTree='/api/me/tree';
  assert.equal((await api(pathTree,{connection:'missing'})).status,409);
  const proposal=await api(pathTree,{connection:a.id,goal:'按原理组织'});
  assert.equal(proposal.status,200);
  assert.match(prompt,/按原理组织/);
  assert.match(prompt,/视觉编码器/);
  assert.doesNotMatch(prompt,/私密反馈|不可外发的小结|node1|node2|level/);
  const {moves,token}=proposal.json;
  assert.deepEqual(moves,[{id:'node1',from:['机器人'],to:['机器人','VLA','模型结构']}]);
  assert.equal(fs.readFileSync(file,'utf8'),JSON.stringify(original));
  const applyTree=pathTree+'-apply';
  assert.equal((await api(applyTree,{token,ids:['node2']})).status,409);
  const saved=(await api(applyTree,{token,ids:['node1']})).json;
  assert.equal(saved.count,1);
  assert.deepEqual(saved.data.concepts.map(c=>c.path),[moves[0].to,['机器人','控制']]);
  assert.equal((await api(applyTree,{token,ids:['node1']})).status,409);
  const back=await api(applyTree,{token:saved.undo});
  assert.equal(back.status,200);
  assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')).concepts,original.concepts);
});

test('界面首次打开可试连接、添加 API 并切到已有账号，切换不会重载页面',async()=>{
  const {renderHome}=await import(appFile('ui/pages.mjs'));
  const page=renderHome({topics:[]},{label:'连接 AI',files:false,ready:false});
  const script=[...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1];
  const elements=new Map(), events=[],requests=[];
  function element(id){
    if(!elements.has(id))elements.set(id,{
      dataset:{},value:'',listeners:{},children:[],hidden:false,style:{setProperty(){}},
      getBoundingClientRect(){return {bottom:50,right:1300};},focus(){},querySelector(){return null;},
      addEventListener(k,fn){this.listeners[k]=fn;},setAttribute(k,v){this[k]=v;},
      append(...x){this.children.push(...x);},replaceChildren(...x){this.children=x;},
      showModal(){this.open=true;},close(){this.open=false;this.listeners.close();},
      reportValidity(){return true;}, reset(){},
    });
    return elements.get(id);
  }
  for (const [,id] of page.matchAll(/id="(wc-[a-z-]+)"/g)) element(id);
  const ai=element('button');
  ai.dataset={ready:'false',mode:'chat',connection:''};
  const ctx=vm.createContext({
    document:{getElementById:id=>elements.get(id),querySelector:()=>ai,createElement:()=>element(Symbol())},
    window:{dispatchEvent:e=>events.push(e),addEventListener(){}},innerHeight:860,innerWidth:1480, CSS:{escape:String},location:{pathname:'/'},
    CustomEvent:class { constructor(type,o){Object.assign(this,{type},o);} },
    async fetch(url,opts){
      assert.equal(url,'/api/connections');
      if(!opts.body)return Response.json({version:'0.4.0',items:[
        {id:'codex',kind:'codex',label:'Codex',ready:true},
        {id:'claude',kind:'claude',label:'Claude Code',ready:true,files:true}
      ]});
      const data=JSON.parse(opts.body);
      requests.push(data);
      if(data.test && data.id==='claude')return Response.json({ok:false,error:'network',proxySource:'system'});
      if(data.test)return Response.json({ok:true});
      return Response.json({ui:{id:data.id||'api-a',label:data.id?'Codex':'数学',files:false,ready:true},spec:'回答规则'});
    },
  });
  vm.runInContext(script,ctx);
  await new Promise(setImmediate);
  const get=k=>element('wc-'+k);
  assert.equal(get('ai').open,true);
  assert.equal(get('ai').dataset.anchored,'false');
  assert.equal(get('form').hidden,true);
  get('options').children.at(-1).children[0].listeners.click();
  assert.equal(get('form').hidden,false);
  get('url').value='https://example.org/v1';
  get('model').value='math';
  get('key').value='fake-secret';
  await get('test').listeners.click();
  assert.equal(requests[0].test,true);
  assert.equal(events.length,0);
  get('form').listeners.submit({preventDefault(){}});
  await new Promise(setImmediate);
  assert.equal(requests[1].action,'add');
  assert.equal(ai.dataset.connection,'api-a');
  assert.equal(get('key').value,'');
  assert.equal(get('ai').open,false);
  await ai.listeners.click();
  assert.equal(get('ai').dataset.anchored,'true');
  get('options').children[0].children[1].listeners.click();
  assert.equal(get('form').hidden,false);
  get('back').listeners.click();
  assert.equal(get('form').hidden,true);
  get('options').children[0].children[0].listeners.click();
  await new Promise(setImmediate);
  assert.equal(requests[2].key,undefined);
  assert.equal(ai.dataset.connection,'codex');
  assert.equal(events.length,2);
  assert.equal(events[1].detail.spec,'回答规则');
  await ai.listeners.click();
  get('options').children[1].children[1].listeners.click();
  await get('test').listeners.click();
  assert.match(get('message').textContent,/系统代理/);
  assert.equal(ai.dataset.connection,'codex');
  assert.equal(events.length,2);
});
