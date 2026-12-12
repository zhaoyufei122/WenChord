import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { backendConfig, startCompatible } from '../src/ai/chat-completions.mjs';
import { dataDir, servicePort } from '../src/runtime/environment.mjs';
import { sourceFile } from '../src/runtime/resources.mjs';
import { listTopics } from '../src/learning/library.mjs';
import { renderTopic, renderHome, renderMe } from '../src/ui/pages.mjs';
import { createTreePlanner, treeMoves } from '../src/learning/knowledge-tree.mjs';
import { learnerBlock, mentionsConcept, meBrief, readProgress, saveProgress, mergeDigest, editConcept, conceptPath, meData } from '../src/learning/mastery.mjs';

function scratch(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'vibe-test-'));
  t.after(()=>fs.rmSync(dir,{ recursive:true,force:true }));
  return dir;
}
test('新安装独立存储，可就地沿用旧数据，优先采用问弦设置', t => {
  const home = scratch(t);
  const fresh = path.join(home,'.wenchord'), old = path.join(home,'.vibe-learning');
  assert.equal(dataDir({},home),fresh);
  fs.mkdirSync(old);
  assert.equal(dataDir({},home),old);
  assert.equal(fs.existsSync(fresh),false);
  fs.mkdirSync(fresh);
  assert.equal(dataDir({},home),fresh);
  assert.equal(dataDir({WENCHORD_HOME:'new',VIBE_LEARNING_HOME:'old'},home),'new');
  assert.equal(servicePort({}),4186);
  assert.equal(servicePort({WENCHORD_PORT:'4190',VIBE_LEARNING_PORT:'4180'}),4190);
  const config=backendConfig({}, {WENCHORD_PROVIDER:'compatible',WENCHORD_MODEL:'local',VIBE_LEARNING_MODEL:'old',WENCHORD_API_KEY:'new',VIBE_LEARNING_API_KEY:'old'});
  assert.equal(config.model,'local');
  assert.equal(config.key,'new');
});
test('知识点可以匹配中文、英文缩写和多词英文名', t => {
  const dir = scratch(t);
  const p = readProgress(dir);
  p.concepts.push({id:'a',name:'近端策略优化（PPO）',level:2,topics:['somewhere'],gaps:['裁剪']});
  saveProgress(dir,p);
  for (const q of ['PPO 怎么算？','近端策略优化','用 ppo 吗','P P O']) assert.match(learnerBlock(dir,'else',q),/裁剪/);
  assert.equal(learnerBlock(dir,'else','支持 support'), '');
  assert.equal(mentionsConcept('std','时序差分（TD）'),false);
  assert.equal(mentionsConcept('attention-mask 怎么写','注意力掩码（Attention Mask）'),true);
});
test('最近的问题保留备注页位置，首页最多显示三条复习内容', t => {
  const dir = scratch(t);
  const f = path.join(dir,'project','data','qa');
  fs.mkdirSync(f,{recursive:true});
  fs.writeFileSync(path.join(dir,'project','topic.json'),'{"title":"项目"}');
  fs.writeFileSync(path.join(f,'one.json'),'{"id":"one","thread":"t1","q":"选中的一段"}');
  assert.equal(listTopics(dir)[0].lastThread,'t1');
  assert.equal(listTopics(dir)[0].lastId,'one');
  const p = readProgress(dir);
  for (let i=0;i<6;i++) p.concepts.push({id:'n'+i,name:'力'+i,review:'2020-01-01',level:2});
  saveProgress(dir,p);
  assert.equal(meBrief(dir).reviews.length,3);
  assert.equal(meBrief(dir).due,6);
});

const cfg = backendConfig({provider:'compatible',model:'tutor'}, {VIBE_LEARNING_API_KEY:'test-only'});
test('模型配置默认保持原样，兼容接口不把密钥放上网页', () => {
  assert.equal(backendConfig({},{}).kind,'claude');
  assert.equal(cfg.endpoint,'http://127.0.0.1:11434/v1/chat/completions');
  assert.throws(()=>backendConfig({provider:'compatible'},{}),/model/);
  assert.throws(()=>backendConfig({provider:'compatible',model:'a',baseUrl:'http://example.org'},{}),/HTTPS/);
  for(const html of [renderTopic('',{title:'测试'},cfg.ui),renderMe({},cfg.ui),renderHome({},cfg.ui)]){
    new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
    assert.ok(html.includes('data-mode="chat"'));
    assert.ok(!html.includes('test-only'));
  }
});
test('流式中文按字节切开，能拼回整段并传图片',async () => {
  const sent = [], delta = [];
  const contents = ['第一步','，代入数字。'];
  const events = contents.map(content=>'data: '+JSON.stringify({choices:[{delta:{content}}]})+'\r\n\r\n').join('')+'data: [DONE]\n\n';
  const output = await startCompatible(cfg, {prompt:'test',system:'教学',images:[{type:'image/png',data:'AAAA'}],onDelta:d=>delta.push(d)}, async (u,p) => {
    sent.push([u,p]);
    return new Response(new ReadableStream({start(controller){
      for (const byte of Buffer.from(events)) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    }}));
  }).done;
  assert.deepEqual(delta,contents);
  assert.equal(output.text,contents.join(''));
  assert.equal(sent[0][1].headers.Authorization,'Bearer test-only');
  assert.equal(JSON.parse(sent[0][1].body).messages[1].content[0].image_url.url,'data:image/png;base64,AAAA');
});
test('完整响应、断流、限额、取消', async () => {
  const run = f => startCompatible(cfg,{prompt:'test',system:'test'},f);
  assert.equal((await run(async()=>Response.json({choices:[{message:{content:'OK'}}]})).done).text,'OK');
  assert.equal((await run(async()=>new Response('data: {"choices":[{"delta":{"content":"x"}}]}\n\n')).done).error,'upstream_error');
  assert.equal((await run(async()=>new Response('',{status:429})).done).error,'rate_limited');
  const a = run((_,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new Error('test')))));
  a.kill();
  assert.equal((await a.done).error,'cancelled');
});

test('用临时目录在内存里走一遍建项目、开题、回答、存储和自评',async t => {
  const dir=scratch(t);
  const original={...process.env};
  const realFetch=globalThis.fetch;
  t.after(()=>{globalThis.fetch=realFetch;process.env=original;});
  process.env.WENCHORD_HOME=dir;
  process.env.WENCHORD_PORT='4198';
  process.env.WENCHORD_PROVIDER='compatible';
  process.env.WENCHORD_API_KEY='mock-only';
  process.env.WENCHORD_MODEL='tutor';
  process.env.WENCHORD_BASE_URL='http://localhost:11434/v1';
  const {handle}=await import('../src/runtime/server.mjs');
  const origin='http://127.0.0.1:4198';
  let calls=0;
  globalThis.fetch=async (_,opts)=>{
    const data=JSON.parse(opts.body);
    assert.equal(data.model,'tutor');
    if (!calls) {
      assert.match(data.messages.at(-1).content,/360×220/);
      assert.doesNotMatch(data.messages.at(-1).content,/只给一个主题代号/);
    }
    const content = ++calls === 1 ? JSON.stringify({title:'小练习',illustration:{lines:[['ink','M38 112 Q180 178 322 112'],['sky',189,90,24]]},sources:[{path:dir}]}) : '{"t":"text","md":"模型回答"}';
    return Response.json({choices:[{message:{content}}]});
  };
  async function api(url,method='GET',body) {
    const req=Object.assign(Readable.from([Buffer.from(JSON.stringify(body||{}))]),{url,method,headers:{origin,host:'127.0.0.1:4198','content-type':'application/json'}});
    let output='',status;
    const res=Object.assign(new EventEmitter(),{
      writeHead(code){status=code;},write(s){output+=s;},end(s=''){output+=s;},
    });
    await handle(req,res);
    return {status,output};
  }
  assert.match((await api('/')).output,/学习空间/);
  const {slug}=JSON.parse((await api('/api/new','POST',{q:'推导',sources:[dir]})).output);
  await new Promise(resolve=>setImmediate(resolve));
  const info=JSON.parse((await api('/'+slug+'/api/topic')).output).topic;
  assert.equal(info.title,'小练习');
  assert.deepEqual(info.illustration,{lines:[['ink','M 38 112 Q 180 178 322 112'],['sky',189,90,24]]});
  assert.deepEqual(JSON.parse((await api('/api/home')).output).topics[0].illustration,info.illustration);
  assert.deepEqual(info.sources,[]);
  assert.equal((await api('/'+slug+'/api/source','POST',{path:dir})).status,403);
  const missing=await api('/'+slug+'/api/ask','POST',{turns:[{content:'看图'}],images:['media/up-abcdef.png']});
  assert.equal(missing.status,400);
  assert.equal(JSON.parse(missing.output).error,'image_missing');
  assert.equal(calls,1);
  const reply=await api('/'+slug+'/api/ask','POST',{turns:[{content:'问题'}],q:'问题'});
  assert.match(reply.output,/模型回答/);
  const doc={id:'qa1',at:new Date().toISOString(),q:'练习',blocks:[{t:'text',md:'模型回答'}],got:'half'};
  assert.equal((await api('/'+slug+'/api/doc?path=qa/qa1','PUT',doc)).status,200);
  const me=JSON.parse((await api('/api/me')).output);
  assert.equal(me.digest.scheduled,false);
  assert.equal(me.pending,1);
  assert.equal(JSON.parse((await api('/api/home')).output).topics[0].lastId,'qa1');
  assert.equal(calls,2);
  assert.ok(fs.existsSync(sourceFile('ui', 'theme.css')));
});

test('档案目录兼容旧记录，保留手动分类，恢复后仍有原来的自动路径',t=>{
  const root=scratch(t),p=readProgress(root);
  const concept={id:'v',name:'视觉编码器',area:'机器人',level:2,by:'ai',gaps:[],evidence:[],topics:[]};
  assert.deepEqual(conceptPath(concept),['机器人']);
  assert.deepEqual(conceptPath(concept,[{title:'VLA 训练'}]),['机器人','VLA','模型结构']);
  assert.deepEqual(conceptPath({area:'数学 > 代数 › 矩阵'}),['数学','代数','矩阵']);
  p.concepts.push(concept);
  const suggest=(path)=>mergeDigest(p,{concepts:[{name:concept.name,id:concept.id,path,area:'机器人',level:3}]},[]);
  suggest(['机器人','视觉']);
  assert.deepEqual(conceptPath(concept),['机器人','视觉']);
  for(const path of [[],['a','b','c','d','e'],['  '],['a>b'],['a'.repeat(33)],'x']) {
    assert.equal(editConcept(p,{id:'v',path}),null);
  }
  const path=['机器人','VLA','模型结构'];
  editConcept(p,{id:'v',path});
  editConcept(p,{id:'v',level:4});
  suggest(['别处']);
  saveProgress(root,p);
  const saved=fs.readFileSync(root+'/progress.json','utf8');
  const entry=meData(root).concepts[0];
  assert.deepEqual(entry.path,path);
  assert.equal(entry.manualPath,true);
  assert.equal(entry.level,4);
  assert.equal(entry.ai,3);
  assert.equal(fs.readFileSync(root+'/progress.json','utf8'),saved);
  const restored=readProgress(root);
  editConcept(restored,{id:'v',resetPath:true});
  assert.deepEqual(conceptPath(restored.concepts[0]),['机器人','视觉']);
});

test('AI 目录拒绝越界或重复的节点和错误路径，固定位置始终优先',()=>{
  const cs=[{id:'a',name:'编码器',path:['机器人']},{id:'b',name:'训练',manualPath:true,path:['机器学习']}];
  for(const bad of [null,{}, {groups:[{}]}, ...[[0],[3],[1,1],['1'],[1,2.5]].map(items=>({groups:[{items,path:['新目录']}]})),
        ...[['a','a'],[' '],['a>b'],['a','b','c','d','e']].map(path=>({groups:[{items:[1],path}]}))]){
    assert.equal(treeMoves(cs,bad),null);
  }
  assert.deepEqual(treeMoves(cs,{groups:[{items:[1,2],path:['机器人']}]}),[]);
  assert.deepEqual(treeMoves(cs,{groups:[{items:[1,2],path:['机器人','VLA']}]}),
    [{id:'a',from:['机器人'],to:['机器人','VLA']}]);
});

test('部分应用、撤销只改目录。其他窗口固定过的位置不会被旧预览覆盖',async t=>{
  const root=scratch(t),p=readProgress(root);
  p.concepts=['动作专家','动作解码器','视觉注意力'].map((name,i)=>({id:'c'+i,name,level:2,area:'机器人',note:'不发送的笔记',evidence:[]}));
  saveProgress(root,p);
  const planner=createTreePlanner(root);
  const generate=()=>planner.suggest('',async()=>({text:'{"groups":[{"path":["机器人","结构"],"items":[1,2,3]}]}'}));
  const stale=await generate();
  editConcept(p,{id:'c2',path:['固定']});
  saveProgress(root,p);
  assert.equal(planner.apply(stale.token,['c1','c2']).error,'stale');
  assert.deepEqual(readProgress(root).concepts,p.concepts);
  const plan=await generate();
  assert.equal(plan.moves.length,2);
  const result=planner.apply(plan.token,['c1']);
  assert.equal(result.count,1);
  const partial=readProgress(root);
  assert.deepEqual(partial.concepts.map(c=>conceptPath(c)),[['机器人'],['机器人','结构'],['固定']]);
  editConcept(partial,{id:'c1',level:4});
  mergeDigest(partial,{concepts:[{name:'动作解码器',path:['别处'],level:1}]},[]);
  saveProgress(root,partial);
  assert.deepEqual(meData(root).concepts[1].path,['机器人','结构']);
  assert.equal(planner.apply(result.undo).count,1);
  assert.deepEqual(meData(root).concepts[1].path,['机器人']);
  assert.equal(meData(root).concepts[1].level,4);
  assert.equal(planner.apply(result.undo).error,'expired');
  const later=planner.apply((await generate()).token,['c0']);
  const edited=readProgress(root);
  saveProgress(root,editConcept(edited,{id:'c0',path:['自定义']}));
  assert.equal(planner.apply(later.undo).error,'stale');
  assert.deepEqual(meData(root).concepts[0].path,['自定义']);
});
