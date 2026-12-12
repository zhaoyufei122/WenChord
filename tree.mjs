// AI 只能为本次临时序号选择目录。预览和撤销放在本机服务内存里，确认时重读档案。
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { category, meData, parseObject, readProgress, saveProgress } from './progress.mjs';

const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const location=c=>({area:c.area,categoryPath:c.categoryPath});
const TTL=30*60*1000;

export function treeMoves(concepts,out) {
  if (!Array.isArray(out?.groups)) return null;
  const used=new Set(), moves=[];
  for(const g of out.groups) {
    const to=category(g?.path);
    if (!to || new Set(to).size!==to.length || !Array.isArray(g.items) || !g.items.length) return null;
    for(const n of g.items) {
      if (!Number.isInteger(n) || n<1 || n>concepts.length || used.has(n)) return null;
      const c=concepts[n-1];
      used.add(n);
      if(c.manualPath || same(c.path,to) || to.at(-1)===c.name) continue;
      moves.push({id:c.id,from:c.path,to});
    }
  }
  return moves;
}

export function createTreePlanner(root) {
  const plans=new Map();
  function remember(entries,undo=false) {
    for(const [key,p] of plans) if(p.expires<=Date.now()) plans.delete(key);
    while (plans.size>=12) plans.delete(plans.keys().next().value);
    const token=randomUUID();
    plans.set(token,{entries,undo,expires:Date.now()+TTL});
    return token;
  }

  async function suggest(goal,generate) {
    const progress=readProgress(root);
    const {concepts}=meData(root,progress);
    if(!concepts.some(c=>!c.manualPath)) return {moves:[]};
    const items=concepts.map((c,i)=>({n:i+1,name:c.name,path:c.path,...(c.manualPath?{fixed:true}:{})}));
    const spec=fs.readFileSync(new URL('tree-spec.md',import.meta.url),'utf8');
    const result=await generate(spec+'\n'+JSON.stringify({goal,items}));
    if (result.error) return {error:result.error};
    const moves=treeMoves(concepts,parseObject(result.text));
    if (!moves) return {error:'parse'};
    if (!moves.length) return {moves};
    const byId=new Map(progress.concepts.map(c=>[c.id,c]));
    const entries=moves.map(m=>{
      const c=byId.get(m.id);
      return {id:c.id,name:c.name,from:m.from,before:location(c),after:{area:m.to[0],categoryPath:m.to}};
    });
    return {token:remember(entries),moves};
  }

  // 只接受勾选的本地 id。模型和网页都不能借此修改程度、证据或手动目录。
  function apply(token,ids) {
    const plan=plans.get(token);
    if(!plan || plan.expires<=Date.now()) return {error:'expired'};
    const {entries,undo}=plan;
    if(!undo && (!Array.isArray(ids)||!ids.length||ids.length>entries.length)) return {error:'selection'};
    const included=new Set(undo?[]:ids);
    const selected=undo?entries:entries.filter(e=>included.has(e.id));
    if(!undo && selected.length!==ids.length) return {error:'selection'};
    const progress=readProgress(root);
    const current=new Map(meData(root,progress).concepts.map(c=>[c.id,c]));
    const byId=new Map(progress.concepts.map(c=>[c.id,c]));
    const reverse=[];
    for(const entry of selected) {
      const c=byId.get(entry.id);
      if (!c || c.manualPath || c.name!==entry.name || !same(location(c),entry.before) ||
          !same(current.get(c.id).path,entry.from)) return {error:'stale'};
      reverse.push({...entry,from:entry.after.categoryPath,before:entry.after,after:entry.before});
    }
    for (const entry of selected) Object.assign(byId.get(entry.id),entry.after);
    progress.updatedAt=new Date().toISOString();
    saveProgress(root,progress);
    plans.delete(token);
    return {count:selected.length,undo:undo?'':remember(reverse,true)};
  }
  return {suggest,apply};
}
