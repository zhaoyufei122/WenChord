import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import os from 'node:os';
import path from 'node:path';
import { sketches, sketchSvg, normalizeSketch } from '../src/ui/illustrations.mjs';
import { buildPreview } from '../src/learning/examples.mjs';
import { APP_ROOT } from '../src/runtime/resources.mjs';
import { renderHome, renderMe, renderTopic } from '../src/ui/pages.mjs';
import { listTopics, resumePoints, topicIllustration, normalizeIllustration } from '../src/learning/library.mjs';
import { allQAs, meBrief, meData } from '../src/learning/mastery.mjs';

// 不启动浏览器，测试真实页面脚本拼出的文字和事件。布局、消毒和选区交给 scripts/check-project.mjs。
function exercise(html, data = [], extra = '', url = 'file:///index.html') {
  const nodes = new Map();
  function element(id) {
    if (!nodes.has(id)) nodes.set(id, {
      id, value:'', textContent:'', style:{}, dataset:{}, hidden:true, handlers:{},
      classList:{toggle(){},contains(){return false;},add(){},remove(){}},
      querySelectorAll(){return [];},querySelector(){return null;},
      addEventListener(type,fn){this.handlers[type]=fn;}, setAttribute(name,value){this[name]=String(value);}, removeAttribute(name){delete this[name];}, focus(){}, scrollIntoView(){},
    });
    return nodes.get(id);
  }
  for(const [,id,txt] of html.matchAll(/<script type="application\/json" id="([^"]+)">([\s\S]*?)<\/script>/g)) element(id).textContent=txt;
  element('model').dataset.mode=html.match(/data-mode="(.*?)"/)[1];
  const {protocol,hash,search,pathname}=new URL(url);
  const ctx=vm.createContext({
    __VL_DATA:{qa:data}, addEventListener(){}, location:{protocol,hash,search,pathname,href:url},
    history:{replaceState(st){this.state=st;}}, ResizeObserver:class {observe(){} disconnect(){}},
    URL, URLSearchParams, AbortController,clearInterval(){},setInterval(){}, clearTimeout(){}, setTimeout(){}, requestAnimationFrame(){},
    CSS:{escape:String}, console, DOMPurify:{sanitize:s=>s,addHook(){}},
    document:{
      compatMode:'CSS1Compat',getElementById:element,querySelectorAll:()=>[],addEventListener(){},
      querySelector:s=>s==='.vl-model'?element('model'):null,
    },
  });
  vm.runInContext('var window=globalThis',ctx);
  for (const file of ['marked.min.js','katex/katex.min.js']) vm.runInContext(fs.readFileSync(path.join(APP_ROOT,'vendor',file),'utf8'),ctx);
  const script = html.match(/<script>\s*(\(\(\) => \{[\s\S]*?)<\/script>/)[1];
  vm.runInContext(script.replace(/\}\)\(\);\s*$/,()=>extra+'\n})();'),ctx,{timeout:12000});
  return {element,ctx};
}
const ui={preview:true,label:'示例',files:false};
test('布局设置在三页同步生效，窗口变窄会保护正文，恢复自动不会改学习记录',()=>{
  const key='wc-reading-layout', store=new Map([['wc-study-project','example']]);
  const localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  function page(html, width=1200) {
    assert.match(html,/id="wc-settings"[^>]*aria-controls="wc-layout"/);
    const script=html.match(/<script id="wc-layout-controller">([\s\S]*?)<\/script>/)[1];
    const nodes={}, events={};
    const get=id=>nodes[id]??={
      style:{setProperty(k,v){this[k]=v;},getPropertyValue(k){return this[k]||'';},removeProperty(k){delete this[k];}},
      dispatch:{},addEventListener(k,fn){this.dispatch[k]=fn;},setAttribute(k,v){this[k]=v;},
      getBoundingClientRect(){return {right:800,bottom:54};},
      showModal(){this.open=true;},close(){this.open=false;this.dispatch.close();}
    };
    const el=k=>get('wc-'+k), root=get('root');
    for(const [,id,min,max] of html.matchAll(/id="wc-(left|right)" type="range" min="(\d+)" max="(\d+)"/g))
      Object.assign(el(id),{min,max});
    const document={documentElement:root,getElementById:k=>k==='stream'?null:get(k)};
    vm.runInNewContext(script,{document,window:{addEventListener(k,fn){events[k]=fn;}},innerWidth:width,innerHeight:800,localStorage});
    el('settings').dispatch.click();
    assert.ok(el('layout').open);
    return {el,root,events};
  }
  const home=page(renderHome({topics:[]}));
  for (const [side,size] of [['left',296],['right',354]]) {
    home.el(side).value=size;
    home.el(side).dispatch.input();
    assert.equal(home.root.style['--wc-'+side],size+'px');
  }
  assert.deepEqual(JSON.parse(store.get(key)),{left:296,right:354});
  const topic=page(renderTopic('',{title:'课堂'}),790);
  assert.equal(topic.root.style['--wc-left'],'296px');
  assert.match(topic.el('layout-note').textContent,/临时缩小/);
  const widths=topic.el('sample').style.gridTemplateColumns.split(' ').map(parseFloat);
  assert.ok(widths[1]>=340);
  const me=page(renderMe({}),560);
  assert.match(me.el('layout-note').textContent,/从左侧打开/);
  me.el('auto').dispatch.click();
  home.events.storage({key});
  assert.equal(home.root.style['--wc-right'],undefined);
  assert.equal(store.has(key),false);
  assert.equal(store.get('wc-study-project'),'example');
  store.set(key,'{"left":"url(example)","right":99999}');
  topic.events.pageshow();
  assert.equal(topic.root.style['--wc-left'],undefined);
  assert.equal(topic.root.style['--wc-right'],undefined);
  localStorage.setItem=()=>{throw new Error('not available');};
  topic.el('left').value=142;topic.el('left').dispatch.input();
  assert.match(topic.el('layout-note').textContent,/无法保存/);
  topic.el('layout-close').dispatch.click();
  assert.equal(topic.el('layout').open,false);
});
test('首页可筛选，能跳到最后一个问题与复习卡',()=>{
  const {element}=exercise(renderHome({topics:[{title:'概率',slug:'a',lastId:'x',lastThread:'t',count:1},{title:'矩阵',slug:'b',count:2}],me:{due:1,reviews:[{id:'abc',name:'测试'}]}},ui));
  assert.match(element('list').innerHTML,/a.html#t=t&amp;q=x/);
  assert.match(element('reviews').innerHTML,/me.html#review-abc/);
  element('search').value='矩 阵';
  element('search').handlers.input();
  assert.doesNotMatch(element('list').innerHTML,/概率/);
  assert.match(element('list').innerHTML,/矩阵/);
});
const sailboat={lines:[['ink','M 78 154 L 305 154 L 253 186 L 107 186 Z'],['sky','M 170 130 L 170 29 L 101 130 Z'],['gold',241,58,22]]};
function imageSource(plan) {
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(sketchSvg(plan));
}
test('首页按领域选装饰插画，无需摘要或模型生成图片地址',()=>{
  for(const [title,kind] of [['人形机器人','reward'],['强化学习','reward'],['Actor-Critic 算法','reward'],['DOA 与阵列','doa'],['相干信号测向','doa'],['机械臂','robotics'],['SmolVLA 结构','robotics'],['文学','study']]) {
    assert.equal(topicIllustration({title}),kind);
    assert.equal(topicIllustration({illustration:{kind:'branch',labels:['a','b','c']},title}),kind);
  }
  assert.equal(topicIllustration({title:'控制',illustration:'reward'}),'reward');
  for(const bad of [{kind:'network'},'https://example.org','../test','<img>']) assert.equal(normalizeIllustration(bad),'');
});
test('学科无需预先列入清单，模型决定轮廓，程序只绘制有限的笔画',()=>{
  for(const plan of Object.values(sketches)) {
    assert.ok(normalizeSketch(plan));
    assert.match(sketchSvg(plan),/viewBox="0 0 360 220"/);
  }
  const topic={title:'海洋气象',illustration:{...sailboat,href:'wrong',style:'no'}};
  assert.deepEqual(topicIllustration(topic),sailboat);
  const {element}=exercise(renderHome({topics:[{...topic,slug:'s'}]}));
  assert.equal(element('topic-art').src,imageSource(sailboat));
  const svg=decodeURIComponent(element('topic-art').src.split(',')[1]);
  assert.match(svg,/M 170 130 L 170 29/);
  assert.match(svg,/cx="241" cy="58"/);
  assert.doesNotMatch(svg,/wrong|<text|<image|href=|onload=|<script|foreignObject/);
  for(const bad of [
    ['ink','M 2 2L 9 9" onload="alert(1)'],['ink','M 0 0 H 999'],['ink','M 1 2 Q 3 4 5'],
    ['gold',-1,4,2],['sky',20,20,30,12],['ink',NaN,5,2],['ink',5,5,Infinity],
    ['__proto__','M0 0L5 5'],['url(x)','M0 0L4 4'],['sky','M1 1'+' L0 0'.repeat(500)]]) {
    assert.equal(sketchSvg({lines:[bad,...sailboat.lines]}),'');
  }
  assert.equal(normalizeSketch({lines:Array(25).fill(['sky',20,20,4])}),null);
  for(const flag of [{interrupted:true},{thread:'other'},{retell:true},{lesson:true}])
    assert.equal(topicIllustration({title:'测向'},[{...flag,illustration:sailboat}]),'doa');
  assert.deepEqual(topicIllustration({title:'测向',illustration:'doa'},[{illustration:sailboat}]),sailboat);
});
test('装饰只记住实际打开的项目，过滤、悬停和键盘焦点不改变配图',()=>{
  const topics=['robotics','doa','reward'].map((illustration,i)=>({title:'项目'+i,slug:'p'+i,illustration,count:2}));
  const {element,ctx}=exercise(renderHome({topics}),[],'window.repaint=render;');
  const art=element('topic-art');
  assert.equal(art.src,imageSource(sketches.robotics));
  ctx.localStorage={getItem:()=> 'p1'};
  ctx.repaint();
  assert.equal(art.src,imageSource(sketches.doa));
  element('search').value='项目2';
  element('search').handlers.input();
  assert.equal(art.src,imageSource(sketches.doa));
  assert.equal(art.href,undefined);
  assert.equal(element('list').handlers.pointerover,undefined);
  assert.equal(element('list').handlers.focusin,undefined);
  ctx.localStorage.getItem=()=> 'deleted';
  ctx.repaint();
  assert.equal(art.src,imageSource(sketches.robotics));
  const live=exercise(renderTopic('',{slug:'p1',title:'测试',sources:[]}),[],'window.remember=rememberProject;');
  let last='';
  live.ctx.localStorage={setItem:(key,value)=>{if(key==='wc-study-project')last=value;}};
  live.ctx.remember();
  assert.equal(last,'p1');
});
test('资料默认仅显示两组可展开的来源，添加时才访问目录，返回后不泄漏目录',async()=>{
  const sources=[{path:'/demo/notes',note:'第一条',map:'地图内容'},{path:'/demo/notes/a.md'},{url:'https://example.org/sample',note:'示例文章，额外说明'},{url:'javascript:test',note:'<img>，不可信'}];
  const {element,ctx}=exercise(renderTopic('',{slug:'p',title:'示例',sources}));
  const requests=[];
  ctx.fetch=async url=>{requests.push(url);return {json:async()=>({dir:'/tmp/demo',dirs:['a','b']})};};
  element('btn-src').handlers.click();
  const body=element('modal-body');
  assert.equal(requests.length,0);
  assert.doesNotMatch(body.innerHTML,/src-dirs|src-path|<img>|href="javascript:/);
  assert.match(body.innerHTML,/本地资料 · 2/);
  assert.match(body.innerHTML,/参考链接 · 2/);
  assert.match(body.innerHTML,/示例文章<\/b><small>example.org/);
  assert.match(body.innerHTML,/地图内容/);
  assert.equal((body.innerHTML.match(/<details class="src-i"/g)||[]).length,4);
  const click=attr=>body.handlers.click({target:{closest:()=>({hasAttribute:name=>name===attr})}});
  click('data-src-add');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(requests.length,1);
  assert.match(body.innerHTML,/src-dirs/);
  assert.doesNotMatch(body.innerHTML,/src-i"/);
  click('data-src-back');
  assert.doesNotMatch(body.innerHTML,/src-dirs/);
  assert.match(body.innerHTML,/参考链接/);
});

test('首页图片上传失败时保留草稿和项目，再次发送只补传失败的图', async ()=>{
  const {ctx,element}=exercise(renderHome({topics:[]}),[],`
    att=[{id:'1',file:{}},{id:'2',file:{}}];
    window.submit=start;
  `,'http://127.0.0.1:4186/');
  const requests=[];
  ctx.FileReader=class {readAsDataURL(){this.result='data:image/png;base64,AA';this.onload();}};
  ctx.fetch=async u=>{
    requests.push(u);
    if(u==='/api/new') return Response.json({slug:'abc'});
    if(requests.length===3) return new Response('',{status:500});
    return Response.json({path:'media/up-abcdef'+requests.length+'.png'});
  };
  element('q').value='看这两张图';
  await ctx.submit();
  assert.match(element('status').textContent,/没传成功/);
  assert.equal(element('q').value,'看这两张图');
  assert.equal(ctx.location.href,'http://127.0.0.1:4186/');
  await ctx.submit();
  assert.deepEqual(requests,['/api/new','/abc/api/upload','/abc/api/upload','/abc/api/upload']);
  assert.equal(new URL(ctx.location.href,'http://127.0.0.1:4186/').searchParams.get('img'),'media/up-abcdef2.png,media/up-abcdef4.png');
});
test('离线包的四个项目、原讲解链接、复习草稿和静态资源都能找到', async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vibe-preview-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  buildPreview(dir);
  const load=name=>fs.readFileSync(path.join(dir,name),'utf8');
  const home=exercise(load('index.html')).element('list').innerHTML;
  const src=exercise(load('index.html')).element('topic-art').src;
  assert.match(decodeURIComponent(src),/data:image\/svg\+xml.*cx="124" cy="104"/);
  assert.doesNotMatch(load('index.html'),/art\/\w+\.webp/);
  const links=[...home.matchAll(/href="([^"]+\.html#q=[^"]+)"/g)];
  assert.equal(links.length,4);
  for (const [,link] of links) {
    const [name,hash]=link.split('#');
    const html=load(name);
    assert.doesNotMatch(html,/(?:src|href)="(?:https?:|\/)/);
    for(const [,file] of html.matchAll(/(?:src|href)="(vendor\/[^"]+)"/g)) assert.ok(fs.existsSync(path.join(dir,file)));
    const data=JSON.parse(html.match(/<script>window.__VL_DATA=(.*?)<\/script>/)[1]);
    assert.equal(hash,'q='+data.qa.filter(q=>!q.thread).at(-1).id);
    const {element}=exercise(html,data.qa);
    const stream=element('stream').innerHTML;
    assert.ok(stream.includes('id="qa-'+data.qa[0].id+'"'));
    assert.doesNotMatch(stream,/katex-error|这张图没画出来/);
    assert.match(stream,/data-follow="example"/);
    assert.doesNotMatch(stream,/details-index|<summary>主线目录/);
    assert.match(stream,/<nav class="toc" id="lesson-outline"[\s\S]*class="jump-list"[\s\S]*id="main"[\s\S]*id="rail"/);
    assert.equal((stream.match(/class="jump-list"/g)||[]).length,1);
    assert.match(html,/id="btn-outline"[^>]*aria-controls="lesson-outline"/);
    for (const [,id,i] of stream.matchAll(/data-locate="([^"]+)" data-view="(\d+)"/g)) {
      const block=data.qa.find(q=>q.id===id).blocks[Number(i)];
      assert.equal(block.t,'view');
      assert.ok(stream.includes('data-figure="'+i+'"'));
    }
    if(name==='vectors.html') {
      assert.match(stream,/data-key="q1:1"/);
      assert.match(stream,/class="scrub" min="1" max="3"/);
      assert.match(stream,/class="advance" aria-label="下一步"/);
    }
    if(name==='attention.html') assert.match(stream,/data-goqa="q2"/);
  }
  const me=exercise(load('me.html')).element('due').innerHTML;
  const quiz=me.match(/href="(gradient.html\?draft=[^"]+)"/)[1].replaceAll('&amp;','&');
  const html=load('gradient.html');
  const {qa}=JSON.parse(html.match(/<script>window.__VL_DATA=(.*?)<\/script>/)[1]);
  const map=exercise(html,qa,`
    window.route=goRoute;
    window.closeRoute=closeMap;
    window.model=mapModel(S.qas);
  `,'file:///gradient.html#map=1');
  const area=map.element('map-scroll'), pathBar=map.element('map-path');
  assert.equal(map.element('mapview').hidden,false);
  assert.equal(map.ctx.model.byId.size,qa.length);
  assert.match(area.innerHTML,/data-stop="q0"/);
  assert.match(area.innerHTML,/data-route="hill"/);
  assert.match(area.innerHTML,/data-tag="sky"/);
  assert.match(area.innerHTML,/data-route="teach"/);
  assert.match(area.innerHTML,/data-mark="0" data-in="q"/);
  assert.match(area.innerHTML,/aria-current="location"/);
  assert.match(area.innerHTML,/半懂/);
  assert.doesNotMatch(area.innerHTML,/data-stop="slope"/);
  map.ctx.route('hill');
  assert.match(area.innerHTML,/data-route="floor"/);
  assert.match(area.innerHTML,/data-stop="slope"/);
  map.ctx.route('floor');
  assert.match(pathBar.innerHTML,/data-route="hill" data-origin="slope"/);
  assert.match(area.innerHTML,/data-stop="bottom"/);
  const search=map.element('map-query');
  search.value='曲线';
  search.handlers.input();
  assert.match(area.innerHTML,/data-go="steeper"/);
  assert.match(area.innerHTML,/<mark>曲线<\/mark>/);
  search.value='xyz123';
  search.handlers.input();
  assert.match(area.innerHTML,/没有匹配/);
  map.element('map-locate').handlers.click();
  assert.equal(search.value,'');
  assert.match(area.innerHTML,/data-stop="q0"/);
  map.ctx.closeRoute();
  assert.equal(map.element('stream-scroll').inert,false);
  assert.equal(map.element('mapview').hidden,true);
  const teach=exercise(html,qa,"tryTransfer('q0r')",'file:///gradient.html#t=teach&q=q0r');
  assert.match(teach.element('stream').innerHTML,/换个条件考我/);
  assert.match(teach.element('stream').innerHTML,/<details class="fold fold-quiz" data-fold="q0r:3"><summary>学习率改成 0.75/);
  assert.doesNotMatch(teach.element('stream').innerHTML,/katex-error/);
  assert.doesNotMatch(teach.element('stream').innerHTML,/id="qa-q0"/);
  assert.match(teach.element('ask-input').value,/预测结果、解释原因/);
  const result=exercise(html,qa,
    'window.model=plotModel(S.qas[0].blocks[2],"q0:2");window.read=plotReadouts;',
    'file:///'+quiz);
  const {read,model}=result.ctx;
  const values=(w,eta)=>Array.from(read(model,{w,eta}),r=>Number(r.v.replace('−','-')));
  assert.deepEqual(values(0,.3),[-4,1.2,1.64]);
  assert.deepEqual(values(0,.75),[-4,3,2]);
  assert.deepEqual(values(0,1),[-4,4,5]);
  assert.deepEqual(values(4,1),[4,0,5]);
  assert.deepEqual(values(1,.5),[-2,2,1]);
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(result.element('ask-input').value,/考考我.*梯度下降/);
  assert.match(quiz,/#t=teach&q=q0r$/);
  assert.ok(result.element('ref-text').textContent.includes(qa.at(-1).q.slice(0,12)));
});
test('地图对长对话、复述支线、没有问题时的空页和含特殊字符的搜索安全可用',()=>{
  const data=Array.from({length:65},(_,i)=>({id:'p'+i,q:'第 '+i+' 题',blocks:[{t:'text',md:'待解释'}]}));
  data.push(
    {id:'a',thread:'teach',retell:{qa:'p61'},q:'我的理解',blocks:[{t:'text',md:'举例'}]},
    {id:'b',thread:'one',anchor:{qa:'a',text:'举例'},q:'例子',blocks:[{t:'text',md:'<img src=x onerror=alert(1)>'}],marks:[{text:'公式'}]},
  );
  const {ctx,element}=exercise(renderTopic('',{title:'练习'},ui),data,`
    openMap();
    window.route=goRoute;
    window.empty=routeHTML(mapModel([]),'','','').body;
    window.hasPath=mapAncestors(learningMap.model.pages.get('one')).map(t=>t.id).join('/');
  `);
  const area=element('map-scroll');
  assert.match(ctx.empty,/提问后/);
  assert.equal(ctx.hasPath,'/teach/one');
  assert.equal([...area.innerHTML.matchAll(/class="map-question"/g)].length,65);
  assert.match(area.innerHTML,/data-route="teach"/);
  ctx.route('teach');
  assert.match(area.innerHTML,/data-route="one"/);
  ctx.route('one');
  assert.match(area.innerHTML,/data-mark="0" data-in="a"/);
  const search=element('map-query');
  search.value='<img';
  search.handlers.input();
  assert.doesNotMatch(area.innerHTML,/<img/);
  assert.match(area.innerHTML,/&lt;img/);
  assert.match(area.innerHTML,/data-go="one" data-qa="b"/);
  search.value='第 63 题';
  search.handlers.input();
  assert.match(area.innerHTML,/data-qa="p63"/);
  assert.doesNotMatch(area.innerHTML,/data-qa="p64"/);
  let prevented=false;
  search.handlers.keydown({key:'Escape',preventDefault(){prevented=true;},stopPropagation(){}});
  assert.ok(prevented);
  assert.equal(search.value,'');
  assert.match(area.innerHTML,/data-qa="b"/);
});
test('插问前后仅有一个左侧目录，主线、插问草稿和右侧引用各就各位',()=>{
  const {element,ctx}=exercise(renderTopic('',{title:'例子'},ui),
    [{id:'one',q:'怎么理解风力',blocks:[{t:'text',md:'风力与方向'}]}],`
    window.before=$('stream').innerHTML;
    $('ask-input').value='主线草稿';
    startNote({full:'风力与方向',start:0,end:2,qa:S.qas[0]});
    S.inputs[S.draft.t]='插问草稿';
    renderStream();
  `);
  const after=element('stream').innerHTML;
  for (const stream of [ctx.before,after]) {
    assert.doesNotMatch(stream,/details-index/);
    assert.equal((stream.match(/id="lesson-outline"/g)||[]).length,1);
    assert.match(stream,/<nav class="toc"[^>]+>[\s\S]*data-locate="one"[\s\S]*<\/nav><div class="main" id="main">[\s\S]*<aside class="rail" id="rail"/);
  }
  assert.match(after,/<aside class="rail"[\s\S]*class="card-quote">风力<[\s\S]*>插问草稿<\/textarea>/);
  assert.equal(element('ask-input').value,'主线草稿');
});
test('按索引跳到图表不用切页，保留进度和提问草稿',()=>{
  const qa={id:'x',q:'为什么',blocks:[{t:'view',kind:'formula',title:'公式',tex:'x^2'}]};
  const {ctx,element}=exercise(renderTopic('',{title:'练习'},ui),[qa],`
    const figure={setAttribute(){},focus(){},scrollIntoView(){window.didScroll=true;}};
    $('qa-x').querySelector=s=>s==='[data-figure="0"]'?figure:null;
    $('stream-scroll').getBoundingClientRect=()=>({top:70});
    $('stream').style.setProperty=()=>{};
    $('btn-outline').handlers.click();
    window.opened=$('stream').dataset.outlineOpen==='true';
    $('ask-input').value='未发送';
    S.stepAt['x:2']=3;
    locateInLesson({dataset:{locate:'x',view:'0'}});
    window.closed=!$('stream').dataset.outlineOpen && $('btn-outline')['aria-expanded']==='false';
    window.position=S.stepAt['x:2'];
  `);
  assert.ok(ctx.opened && ctx.didScroll && ctx.closed);
  assert.equal(ctx.position,3);
  assert.equal(element('ask-input').value,'未发送');
});
test('兼容模式的提问没有附带本机资料或写文件的指示',()=>{
  const topic={title:'课程',brief:'资料底稿',sources:[{path:'/local/demo',map:'项目地图内容'}]};
  const extra="window.promptText=buildPrompt('继续','',false,null,[],null);";
  const chat=exercise(renderTopic('',topic,{files:false,label:'本机接口'}),[],extra);
  const files=exercise(renderTopic('',topic),[],extra);
  assert.doesNotMatch(chat.ctx.promptText,/\/local\/demo|资料底稿|项目地图内容|用 Write 写到/);
  assert.match(files.ctx.promptText,/\/local\/demo/);
  assert.match(files.ctx.promptText,/用 Write 写到/);
  assert.equal(chat.element('btn-src').hidden,true);
  assert.equal(files.element('btn-src').hidden,false);
});
test('档案可以展开超过四条的复习列表',()=>{
  const cs=Array.from({length:6},(_,i)=>({id:'n'+i,name:'概念',review:'2020',due:true,level:1,evidence:[],topics:[],gaps:[]}));
  const {element}=exercise(renderMe({concepts:cs,log:{days:[]}},ui));
  assert.doesNotMatch(element('due').innerHTML,/review-n5/);
  element('due-more').handlers.click();
  assert.match(element('due').innerHTML,/review-n5/);
});
test('收起推导后备注跟着算式，滚动不会把它推到后面的问答旁',()=>{
  const {element,ctx}=exercise(renderTopic('',{title:'推导'},ui),[],'window.layoutRail=layoutRail;');
  const card=element('example-card'), rail=element('rail');
  card.dataset.t='note';
  card.offsetHeight=120;
  rail.querySelectorAll=()=>[card];
  ctx.getComputedStyle=()=>({position:'absolute'});
  let scroll=1800, open=false;
  const formula={getClientRects:()=>[{}],getBoundingClientRect:()=>({top:300-scroll})};
  const line={parentElement:formula,getClientRects:()=>open?[{}]:[],
    getBoundingClientRect:()=>({top:open?460-scroll:0})};
  element('main').querySelector=()=>line;
  rail.getBoundingClientRect=()=>({top:-scroll});
  ctx.layoutRail();
  assert.equal(card.style.top,'292px');
  scroll+=600;
  ctx.layoutRail();
  assert.equal(card.style.top,'292px');
  open=true;
  ctx.layoutRail();
  assert.equal(card.style.top,'452px');
});
test('过程图翻页只推进阅读，主动点问号才引用当时的一步',()=>{
  const qa={id:'story',q:'花怎么生长',blocks:[{t:'view',kind:'steps',title:'萌芽',steps:[{md:'吸水'},{md:'伸出幼根'}]}]};
  const {element,ctx}=exercise(renderTopic('',{title:'花园'},ui),[qa],`
    const st={dataset:{key:'story:0'},closest:()=>true,querySelectorAll:()=>[],querySelector:()=>null};
    const frames=[{},{}].map(()=>({classList:{toggle(){}}}));
    st.querySelectorAll=s=>s==='.st-frame'?frames:[];
    setStep(st,1);
    window.pure=!S.ref && $('ref').hidden;
    $('ask-input').value='我的问题';
    chooseFigure(st.dataset.key);
    setStep(st,0);
    window.captured=S.ref?.text;
    $('clear-ref').handlers.click();
    setStep(st,1);
    window.cleared=!S.ref && $('ref').hidden;
  `);
  assert.equal(ctx.pure,true);
  assert.equal(ctx.cleared,true);
  assert.match(ctx.captured,/第 2 步.*伸出幼根/);
  assert.match(element('stream').innerHTML,/data-ask-figure="story:0"/);
  assert.equal(element('ask-input').value,'我的问题');
});
test('推导、函数图、追问引用和草稿使用页面里的真实函数',()=>{
  const qa = {id:'x',q:'怎么求梯度？',blocks:[
    {t:'text',md:'公式 $x^2$ 和金额 $5 或 $10。'},
    {t:'view',kind:'calc',title:'求导',given:[{sym:'a',value:'2'}],lines:[{tex:'x^2',say:'第一行'},{tex:'2x',say:'第二行'}]},
    {t:'view',kind:'plot',title:'曲线',curves:[{f:'x^2'}],params:[{name:'w',min:0,max:4,value:1}],tangents:[{at:'w'}]},
  ]};
  const {ctx,element}=exercise(renderTopic('',{title:'练习'},ui),[qa],`
    function item(i) {
      const classes = new Set(), button = {dataset:{}, setAttribute(k,v){this[k]=v;}};
      return {
        classList:{toggle(k,on){if(on) classes.add(k);else classes.delete(k);},contains:k=>classes.has(k)},
        getAttribute:()=>String(i+1), querySelector:()=>button, button,
      };
    }
    const frames = [item(0),item(1)], rows = [item(0),item(1)];
    const meter={dataset:{}}, back={}, go={...item(0).button,classList:item(0).classList,dataset:{}};
    const track={style:{setProperty(k,v){this[k]=v;}},setAttribute(k,v){this[k]=v;},closest:()=>step};
    const step = {
      dataset:{key:'x:1'}, closest:()=>true,
      querySelectorAll:s=>s==='.st-frame'?frames:s==='.cl-row'||s==='.st-pic [data-step]'?rows:[],
      querySelector:s=>({'.scrub':track,'.meter':meter,'.advance':go,'.rewind':back})[s],
    };
    const root={querySelectorAll:s=>s==='.st'?[step]:[]};
    applySteps(root);
    $('ask-input').value='我还在写';
    let focused=false;
    $('ask-input').focus=()=>{focused=true;};
    const reading=()=>!S.ref && $('ref').hidden && $('ask-input').value==='我还在写' && !focused;
    window.guided=go['aria-label']==='下一步' && back.disabled && rows[1].classList.contains('st-off');
    walkStep(step,false);
    window.noAutoRef=[reading()];
    window.done=stepOf(step)===1 && go['aria-label']==='重看' && track.style['--filled']==='100%';
    walkStep(step,false);
    window.noAutoRef.push(reading());
    window.repeat=stepOf(step)===0 && go['aria-label']==='下一步';
    track.value='2';
    scrubStep(track);
    window.jumped=stepOf(step)===1;
    window.noAutoRef.push(reading());
    walkStep(step,true);
    window.back=stepOf(step)===0 && back.disabled;
    window.noAutoRef.push(reading());
    $('ask-input').value='';
    walkStep(step,false);
    applySteps(root);
    window.both=rows.every(r=>!r.classList.contains('st-off'));
    chooseLine(step,0);
    window.askEarlier=stepOf(step)===1 && S.ref.text.includes('第一行') && focused;
    const chosen=S.ref;
    walkStep(step,true);
    walkStep(step,false);
    window.stillChosen=chosen===S.ref && S.activeLine==='x:1:0';
    chooseLine(step,1);
    window.draft=$('ask-input').value;
    window.progress=meter.dataset.progress;
    window.line=S.ref.text;
    const graph={};
    const plot = {
      dataset:{key:'x:2',plot:JSON.stringify(S.qas[0].blocks[2])}, closest:()=>true,
      querySelectorAll:s=>s==='.pl-p input'?[slider]:[],
      querySelector:()=>graph,
    };
    const slider={dataset:{p:'w'},value:'3',closest:()=>plot,parentNode:{querySelector:()=>null}};
    plotInput(slider);
    window.plotUnchanged=S.ref.text===window.line;
    chooseFigure(plot.dataset.key);
    window.graph=graph.innerHTML;
    fillFollowup('x','quiz');
    window.material=buildPrompt('这个值？','',false,null,[],S.ref);
    window.quiz=$('ask-input').value;
    $('ask-input').value='未完成的问题';
    fillFollowup('x','example');
  `);
  assert.deepEqual(Array.from(ctx.noAutoRef),[true,true,true,true]);
  assert.ok(ctx.stillChosen && ctx.plotUnchanged);
  assert.ok(ctx.guided && ctx.both && ctx.askEarlier);
  assert.ok(ctx.done && ctx.repeat && ctx.jumped && ctx.back);
  assert.match(ctx.draft,/中间的计算/);
  assert.match(ctx.line,/第 2 步.*2x.*第二行/);
  assert.equal(ctx.progress,'2 / 2');
  assert.match(ctx.graph,/<path/);
  assert.match(ctx.material,/w=3，切线斜率=6/);
  assert.match(ctx.material,/已知：a=2/);
  assert.match(ctx.quiz,/先让我答/);
  assert.equal(element('ask-input').value,'未完成的问题');
  assert.equal(element('ref').hidden,false);
  element('clear-ref').handlers.click();
  assert.equal(element('ref').hidden,true);
  const view=element('stream').innerHTML;
  assert.match(view,/class="st layer says calc" data-key="x:1"/);
  assert.match(view,/data-ask-figure="x:2"/);
  assert.match(view,/class="scrub" min="1" max="2"/);
  assert.match(view,/class="advance" aria-label="下一步"/);
  assert.doesNotMatch(view,/data-read=|read-options|逐行自测|揭开一行|继续推演/);
  assert.match(view,/class="katex"/);
  assert.ok(view.includes('$5 或 $10'));
  assert.match(view,/data-follow="quiz"/);
  assert.ok(!view.includes('katex-error'));
});

// 只读重放可选目录，默认的 npm test 不使用个人数据。
if(process.env.VL_CHECK_DATA) test('已有问答的各页都可以生成',()=>{
  const root=process.env.VL_CHECK_DATA;
  const qs=allQAs(root);
  const topics=listTopics(root);
  exercise(renderHome({topics,me:meBrief(root)}));
  exercise(renderMe(meData(root)));
  let count=0,branches=0;
  for(const t of topics){
    const data=qs.filter(x=>x.slug===t.slug).map(x=>x.qa);
    const {ctx}=exercise(renderTopic(path.join(root,t.slug)),data,`
      window.n=S.qas.filter(q=>!qaHTML(q).includes('这张图没画出来。')).length;
      const model=mapModel(S.qas), visited=new Set();
      function visit(p) {
        if(visited.has(p.id)) throw new Error('重复路线');
        visited.add(p.id);
        const view=routeHTML(model,p.id,p.items[0]?.q.id,'');
        for(const it of p.items) {
          if(!view.body.includes('data-stop="'+esc(it.q.id)+'"')) throw new Error('遗漏问题');
          for(const child of it.children) {
            if(!view.body.includes('data-route="'+esc(child.id)+'"')) throw new Error('遗漏支线');
            visit(child);
          }
        }
      }
      visit(model.pages.get(''));
      if (visited.size!==model.pages.size || model.byId.size!==S.qas.length) throw new Error('路线不完整');
      window.branches=visited.size-1;
    `);
    count+=ctx.n; branches+=ctx.branches;
  }
  assert.equal(qs.length,count);
  console.log('项目数',topics.length,'问答数',count,'支线',branches);
});

async function concurrentPage() {
  const data=[{id:'origin',at:'2020-01-01',q:'学习函数',blocks:[{t:'text',md:'变化率'}]}];
  const {ctx,element}=exercise(renderTopic('',{slug:'a',title:'函数'}),data,
    'Object.assign(window,{S,ask,fillFollowup,startNote,setRef,makeRef})');
  await Promise.resolve();
  const calls=[],saved=[];
  ctx.S.sample=(turns,opts)=>new Promise((resolve,reject)=>{
    calls.push({turns,opts,finish:(md,extra)=>resolve({text:JSON.stringify({t:'text',md})+(extra?'\n'+JSON.stringify(extra):'')})});
    opts.signal.addEventListener('abort',()=>reject({code:'cancelled'}));
  });
  ctx.S.db={doc:key=>({set:doc=>saved.push({key,doc})})};
  return {ctx,element,calls,saved,data};
}

test('旧项目只随一次主线提问补画，过程与正文、并发提问和追问相互独立',async()=>{
  const {ctx,element,calls,saved}=await concurrentPage();
  const one=ctx.ask('继续'), two=ctx.ask('同时问一个别的问题');
  assert.match(calls[0].turns[0].content,/可选的首页装饰/);
  assert.doesNotMatch(calls[1].turns[0].content,/可选的首页装饰/);
  calls[0].finish('解释',{t:'illustration',...sailboat});
  calls[1].finish('另一问');
  await Promise.all([one,two]);
  assert.equal(calls.length,2);
  const art=saved.find(x=>x.doc.illustration).doc;
  assert.equal(art.blocks.length,1);
  assert.equal(art.blocks[0].md,'解释');
  assert.doesNotMatch(element('stream').innerHTML,/M 78 154|illustration/);
  assert.deepEqual(JSON.parse(JSON.stringify(topicIllustration({title:'测向'},ctx.S.qas))),sailboat);
  const next=ctx.ask('继续学');
  assert.doesNotMatch(calls[2].turns[0].content,/可选的首页装饰|M 78 154/);
  calls[2].finish('第三答');
  await next;
});
test('旧项目收到不合规范的画笔保留原讲解，下次无需再画',async()=>{
  const {ctx,calls,saved}=await concurrentPage();
  const one=ctx.ask('继续');
  calls[0].finish('主线内容',{t:'illustration',lines:[['ink','<svg>']]});
  await one;
  assert.equal(saved[0].doc.illustration,null);
  assert.equal(saved[0].doc.blocks[0].md,'主线内容');
  const next=ctx.ask('再讲一点');
  assert.doesNotMatch(calls[1].turns[0].content,/可选的首页装饰/);
  calls[1].finish('讲解');
  await next;
});
test('同页出题时能切换连接继续追问，倒序完成仍按发送顺序保存',async()=>{
  const {ctx,element,calls,saved}=await concurrentPage();
  const m=element('model');
  m.textContent='出题老师'; m.dataset.connection='a';
  ctx.fillFollowup('origin','quiz');
  const one=ctx.ask(element('ask-input').value);
  assert.equal(calls.length,1);
  assert.equal(element('btn-send').disabled,false);
  m.textContent='讲题老师'; m.dataset.connection='b';
  ctx.setRef({qa:'origin',text:'变化率'});
  const two=ctx.ask('为什么这里有负号？');
  assert.equal(calls.length,2);
  assert.equal(calls[0].opts.connection,'a');
  assert.equal(calls[1].opts.connection,'b');
  assert.equal((element('jobs').innerHTML.match(/data-stop=/g)||[]).length,2);
  assert.equal((element('stream').innerHTML.match(/id="pending-/g)||[]).length,2);
  assert.match(calls[1].turns[0].content,/变化率/);
  assert.doesNotMatch(calls[1].turns[0].content,/先让我答/);
  calls[1].finish('先回答追问');
  await two;
  assert.equal(ctx.S.jobs.size,1);
  assert.ok(element('stream').innerHTML.indexOf('先让我答')<element('stream').innerHTML.indexOf('先回答追问'));
  calls[0].finish('再给一道题');
  await one;
  assert.equal(ctx.S.jobs.size,0);
  assert.equal(new Set(saved.map(x=>x.key)).size,2);
  assert.deepEqual(Array.from(ctx.S.qas.slice(1),q=>q.model),['出题老师','讲题老师']);
  assert.equal(ctx.S.qas[1].blocks[0].md,'再给一道题');
  assert.equal(ctx.S.qas[2].replyTo.text,'变化率');
  assert.equal(element('jobs').hidden,true);
});

test('两条选区追问和出题同时运行，单独取消不会覆盖新草稿或丢失另一条来源',async()=>{
  const {ctx,element,calls,saved,data}=await concurrentPage();
  const first=ctx.ask('请出题');
  const note=(start,end,text)=>{
    ctx.startNote({qa:data[0],full:'变化率',start,end});
    return ctx.ask(text,{t:ctx.S.draft.t,card:true});
  };
  const second=note(0,2,'解释变化');
  const third=note(2,3,'解释变化率');
  assert.equal(calls.length,3);
  element('ask-input').value='我正在写的第四问';
  const ids=Array.from(ctx.S.jobs.keys());
  element('jobs').handlers.click({target:{dataset:{stop:ids[2]}}});
  await third;
  assert.equal(calls[2].opts.signal.aborted,true);
  assert.equal(calls[1].opts.signal.aborted,false);
  assert.equal(calls[0].opts.signal.aborted,false);
  calls[1].finish('变化的含义');
  await second;
  calls[0].finish('练习题');
  await first;
  assert.equal(element('ask-input').value,'我正在写的第四问');
  assert.equal(saved.length,2);
  assert.equal(saved[0].doc.anchor.text,'变化');
  assert.equal(saved[1].doc.thread,undefined);
});

test('项目默认接上主线 C，另开 B 的多层追问并能沿原路返回 B',()=>{
  const qa=(id,thread,from)=>({id,thread,q:'问题'+id,blocks:[{t:'text',md:'讲解'}],...(from?{anchor:{qa:from,text:'讲解',start:0,end:2}}:{})});
  const data=[qa('a'),qa('b'),qa('c'),qa('d','one','b'),qa('e','sibling','b'),qa('f','nested','d'),qa('g','nested')];
  const resume=resumePoints([...data,{...qa('teach','rt'),retell:{qa:'b'}}]);
  assert.equal(resume.mainId,'c');
  assert.equal(resume.lastId,'g');
  assert.equal(resume.sourceNumber,2);
  const home=exercise(renderHome({topics:[{slug:'one',title:'练习',...resume}]},ui)).element('list').innerHTML;
  assert.match(home,/class="proj" href="one.html#q=c"/);
  assert.match(home,/class="resume-branch" href="one.html#t=nested&amp;q=g"/);
  assert.match(home,/继续第 2 问的追问/);
  const {ctx,element}=exercise(renderTopic('',{title:'练习'},ui),data,
    'Object.assign(window,{S,originOf,navigate,lessonIndex,toggleOutline})','file:///one.html#t=nested&q=g');
  assert.equal(ctx.S.page,'nested');
  assert.equal(ctx.originOf('nested').id,'b');
  assert.match(element('crumbs').innerHTML,/source-chip" data-go="" data-source="b".*追问 · 回主线 02/);
  const toc=()=>element('stream').innerHTML.split('</nav>')[0];
  assert.match(toc(),/data-go="one"/);
  assert.doesNotMatch(toc(),/data-entry="b"|data-go="sibling"/);
  const moves=[];
  element('lesson-view').animate=frames=>{moves.push(frames[0].transform);return {cancel(){}};};
  let at;
  element('qa-b').scrollIntoView=()=>{at='b';};
  ctx.navigate('',{source:'b'});
  assert.equal(at,'b');
  assert.equal(ctx.S.page,'');
  assert.equal(ctx.history.state.i,0);
  assert.match(toc(),/data-entry="b".*data-outline="b" aria-expanded="false".*outline-extra" hidden.*data-go="one".*data-go="sibling"/);
  assert.doesNotMatch(toc(),/data-go="nested"/);
  ctx.toggleOutline('b');
  assert.match(ctx.lessonIndex(data.slice(0,3)),/data-outline="b" aria-expanded="true"/);
  ctx.navigate('one');
  assert.match(toc(),/data-entry="d".*data-go="nested"/);
  assert.deepEqual(moves,['translateX(-18px)','translateX(18px)']);
  ctx.matchMedia=()=>({matches:true});
  ctx.navigate('nested');
  assert.equal(moves.length,2);
  assert.equal(resumePoints([qa('x','loop','x')]).sourceNumber,0);
});

test('知识树按路径收纳，能折叠、搜索、按掌握度筛选，只展开当前选中的说明',()=>{
  const cs=['视觉编码器','投影层','矩阵'].map((name,i)=>({id:'c'+i,name,level:[4,2,1][i],
    path:i<2?['机器人','VLA','模型结构']:['数学'],gaps:[],note:'说明'+i,topics:[],evidence:[]}));
  const {ctx,element}=exercise(renderMe({concepts:cs,log:{days:[]}},ui),[],`
    window.branch=toggleBranch;
    window.select=id=>{ selected=id;redrawTree(); };
    window.filterBy=level=>{filter=level;redrawTree();};
  `);
  const tree=()=>element('areas').innerHTML;
  assert.match(tree(),/机器人.*distribution.*VLA/);
  assert.doesNotMatch(tree(),/模型结构|视觉编码器|说明0/);
  ctx.branch(JSON.stringify(['机器人','VLA']));
  assert.match(tree(),/模型结构/);
  ctx.branch(JSON.stringify(['机器人','VLA','模型结构']));
  assert.match(tree(),/视觉编码器.*var\(--l4\);width:100%.*投影层.*var\(--l2\);width:50%/);
  ctx.select('c0');
  assert.match(tree(),/说明0/);
  assert.doesNotMatch(tree(),/说明1/);
  element('tree-fold').handlers.click();
  assert.doesNotMatch(tree(),/VLA|说明0/);
  const search=element('cs-search');
  search.value='vla';search.handlers.input();
  assert.match(tree(),/机器人.*VLA.*模型结构.*视觉编码器/);
  assert.doesNotMatch(tree(),/数学/);
  ctx.filterBy(2);
  assert.match(tree(),/投影层/);
  assert.doesNotMatch(tree(),/视觉编码器/);
});

test('AI 整理目录先预览，再勾选、看整棵树、确认和撤销，关闭会取消请求',async()=>{
  const cs=['动作专家','视觉编码器','矩阵'].map((name,i)=>({id:'n'+i,name,level:i+1,path:i===2?['数学']:['机器人'],gaps:[],topics:[],evidence:[]}));
  const original={concepts:cs,log:{days:[]}};
  const {element,ctx}=exercise(renderMe(original,{ready:true,label:'模型',id:'ai1',files:false}),[], '', 'http://localhost:4186/_me/');
  element('model').dataset.connection='ai1';
  const calls=[];
  const to=['机器人','VLA','模型结构'];
  ctx.fetch=async(url,opts)=>{
    const body=JSON.parse(opts.body);
    calls.push([url,body]);
    if(url==='/api/me/tree') return Response.json({token:'ok',moves:cs.slice(0,2).map(c=>({id:c.id,from:c.path,to}))});
    const data=structuredClone(original);
    if(body.token==='ok') data.concepts[0].path=to;
    return Response.json({data,count:1,undo:body.token==='ok'?'undo':''});
  };
  const click=id=>element(id).handlers.click();
  const submit=()=>element('plan-form').handlers.submit({preventDefault(){}});
  click('arrange');
  assert.equal(calls.length,0);
  element('plan-goal').value='按组成分支';
  await submit();
  assert.deepEqual(calls,[['/api/me/tree',{goal:'按组成分支',connection:'ai1'}]]);
  const preview=element('plan-tree');
  assert.equal(element('areas').hidden,true);
  assert.match(preview.innerHTML,/VLA.*模型结构.*动作专家.*原来在 机器人/);
  assert.doesNotMatch(preview.innerHTML,/矩阵/);
  preview.handlers.change({target:{dataset:{include:'n1'},checked:false}});
  assert.equal(element('plan-apply').textContent,'应用 1 项');
  click('plan-view');
  assert.match(preview.innerHTML,/矩阵/);
  assert.doesNotMatch(preview.innerHTML,/data-include/);
  await click('plan-apply');
  assert.deepEqual(calls[1],['/api/me/tree-apply',{token:'ok',ids:['n0'] }]);
  assert.equal(element('areas').hidden,false);
  assert.match(element('areas').innerHTML,/VLA/);
  assert.equal(element('undo-line').hidden,false);
  await click('undo-tree');
  assert.deepEqual(calls[2],['/api/me/tree-apply',{token:'undo'}]);
  assert.doesNotMatch(element('areas').innerHTML,/VLA/);
  click('arrange');
  let signal;
  ctx.fetch=async(url,opts)=>new Promise((_,reject)=>{signal=opts.signal;signal.addEventListener('abort',()=>reject(new Error('cancelled')));});
  const waiting=submit();
  click('plan-close');
  await waiting;
  assert.equal(signal.aborted,true);
  assert.equal(element('organizer').hidden,true);
});

test('大批量建议先按分支呈现，全部展开可核对，关闭离线预览不会改动档案',()=>{
  const concepts=Array.from({length:42},(_,i)=>({
    id:'c'+i,name:'节点'+i,path:['原位置'],level:i%4+1,gaps:[],topics:[],evidence:[],
  }));
  const demoMoves=concepts.map((c,i)=>({id:c.id,from:c.path,to:[i<18?'A':'B','主题'+i%4]}));
  const {element}=exercise(renderMe({concepts,demoMoves,log:{days:[]}},ui));
  const click=id=>element(id).handlers.click();
  const html=()=>element('plan-tree').innerHTML;
  const old=element('areas').innerHTML;
  click('arrange');
  assert.equal(element('plan-apply').hidden,true);
  assert.match(html(),/aria-expanded="false"/);
  assert.doesNotMatch(html(),/原来在/);
  assert.equal(element('tree-fold').textContent,'全部展开');
  click('tree-fold');
  assert.equal((html().match(/data-include=/g)||[]).length,42);
  click('tree-fold');
  assert.doesNotMatch(html(),/data-include=/);
  click('plan-close');
  assert.equal(element('areas').innerHTML,old);
  assert.equal(element('areas').hidden,false);
});
