// 每个连接有独立的编号。网页只能选编号，不能传入可执行路径，也拿不到密钥。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { backendConfig } from './chat-completions.mjs';

export function clientPath(name, env=process.env, platform=process.platform) {
  const win = platform === 'win32';
  const dirs = (env.PATH || '').split(path.delimiter).concat(path.join(os.homedir(),'.local','bin'));
  if (win && env.APPDATA) dirs.push(path.join(env.APPDATA,'npm'));
  for (const dir of dirs) {
    if (!path.isAbsolute(dir)) continue;
    const binary = path.join(dir, name + (win ? '.exe' : ''));
    try {
      fs.accessSync(binary, fs.constants.X_OK);
      if (fs.statSync(binary).isFile()) return { program:binary, args:[] };
    } catch {}
    // Windows 的 npm 通常创建 .cmd。直接用自带的 Node 启动官方 JS 入口，避免调用 cmd.exe。
    if (win) {
      const entry = path.join(dir, 'node_modules', ...(name === 'codex' ?
        ['@openai','codex','bin','codex.js'] : ['@anthropic-ai','claude-code','cli.js']));
      if (fs.existsSync(entry)) return { program:process.execPath, args:[entry] };
    }
  }
}

export function createConnections({settings, saved, persist, env=process.env, client=clientPath}) {
  const items = new Map();
  const add = (id, cfg, ready=true) => items.set(id, {...cfg, id, ready, ui:{...cfg.ui, id, ready}});
  for (const kind of ['claude','codex']) {
    const cli = client(kind);
    add(kind, {kind, cli, ui:{label:kind==='claude'?'Claude Code':'Codex', files:kind==='claude'}}, !!cli);
  }
  for (const script of Array.isArray(settings.scripts) ? settings.scripts : []) {
    const {id,name,program,args=[]} = script || {};
    if (!/^[\w-]{1,40}$/.test(id||'') || !name || typeof program !== 'string' || !path.isAbsolute(program) ||
        !Array.isArray(args) || !args.every(x=>typeof x==='string')) continue;
    add('script-'+id, { kind:'script', cli:{program,args}, ui:{label:String(name).slice(0,48), files:false} }, fs.existsSync(program));
  }
  const base = backendConfig(settings,env);
  const fixed = env.WENCHORD_PROVIDER || env.VIBE_LEARNING_PROVIDER;
  if (base.kind==='compatible') add('configured',base);
  function api(id, form) {
    const model = String(form.model||'').trim();
    const baseUrl = String(form.baseUrl||'').trim();
    const key = String(form.key||'').trim();
    if (!baseUrl || !model || model.length>160 || baseUrl.length>1024 || /\/chat\/completions\/?$/i.test(baseUrl)) {
      throw new Error('请填模型名称和基础地址，地址末尾无需加 /chat/completions。');
    }
    if (!/^[\x21-\x7e]{0,4096}$/.test(key)) throw new Error('请检查 API Key 中的空格或特殊字符。');
    const cfg = backendConfig({provider:'compatible', model, baseUrl}, {WENCHORD_API_KEY:key});
    const label = String(form.label||'').trim().slice(0,48) || model;
    return {...cfg,id,ui:{...cfg.ui,label,id,ready:true},ready:true,
      profile:{id,baseUrl,model,label,needsKey:!!key}};
  }
  for (const p of Array.isArray(saved?.profiles) ? saved.profiles : []) {
    if (!/^api-[a-f0-9-]{36}$/.test(p?.id)) continue;
    const cfg=api(p.id,{...p,key:''});
    cfg.profile.needsKey=!!p.needsKey;
    add(p.id,cfg,!p.needsKey);
  }
  const initial=base.kind==='compatible'?'configured':base.kind;
  let active = fixed ? initial : items.has(saved?.active) ? saved.active : settings.provider ? initial : '';
  const get = (id=active) => items.get(id);
  const ui = (id=active) => get(id)?.ui || {id:'',label:'连接 AI',files:false,ready:false};
  const list = () => ({active,items:Array.from(items.values(), c=>({
    ...c.ui, kind:c.kind, editable:!!c.profile, model:c.model,
    address:c.profile?.baseUrl || (c.endpoint && new URL(c.endpoint).origin),
  }))});
  function candidate(body) {
    if (body?.action==='add') return api('api-'+randomUUID(),body);
    const old = get(body?.id || '');
    if (!old) throw new Error('没有找到这个连接，请重新选择。');
    if (body.key && old.profile) return api(old.id,{...old.profile,key:body.key});
    if (!old.ready) throw new Error(old.profile?'请重新输入这个连接的密钥。':'请先安装并登录对应的客户端，然后重新启动问弦。');
    return old;
  }
  function change(body) {
    const next = new Map(items);
    let selected = active;
    if (body?.action==='remove') {
      if (!get(body.id)?.profile) throw new Error('此连接不能删除。');
      next.delete(body.id);
      if (selected===body.id) selected='';
    } else {
      const cfg=candidate(body);
      selected=cfg.id;
      next.set(selected,cfg);
    }
    // 先保存成功再变更会话。白名单里只有非敏感的接口信息。
    persist({active:selected,profiles:[...next.values()].filter(x=>x.profile).map(x=>x.profile)});
    items.clear();
    for (const [id,value] of next) items.set(id,value);
    active=selected;
    return ui();
  }
  return {get,ui,list,candidate,change};
}

// 账号由原客户端管理。每次在独立临时目录启动，通过标准输入传一份完整材料。
export function startTextClient(cfg, {prompt,system,onDelta=()=>{}}, errorCode) {
  const env={...process.env};
  for (const k of ['WENCHORD_API_KEY','VIBE_LEARNING_API_KEY','CODEX_THREAD_ID','CODEX_SHELL','CODEX_INTERNAL_ORIGINATOR_OVERRIDE']) delete env[k];
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'wenchord-'));
  const args=[...cfg.cli.args];
  if (cfg.kind==='codex') args.push('exec','--skip-git-repo-check','--ephemeral','--sandbox','read-only','--color','never','-');
  let aborted=false, text='', stderr='', timeout=false;
  const child=spawn(cfg.cli.program,args,{cwd,env,windowsHide:true,stdio:'pipe'});
  const kill=()=>{aborted=true; child.kill();};
  const timer=setTimeout(()=>{timeout=true;kill();},300000);
  const done=new Promise(resolve=>{
    let error;
    child.on('error',e=>{error=e.code==='ENOENT'?'no_cli':'upstream_error';});
    child.stdout.setEncoding('utf8').on('data',part=>{if(!aborted){text+=part; onDelta(part);}});
    child.stderr.setEncoding('utf8').on('data',part=>{stderr=(stderr+part).slice(-3000);});
    child.stdin.on('error',()=>{});
    child.on('close',code=>{
      clearTimeout(timer);
      try { fs.rmSync(cwd,{recursive:true,force:true}); } catch {}
      if(aborted) resolve({error:timeout?'network':'cancelled',text:''});
      else if(error||code!==0||!text.trim()) resolve({error:error||errorCode(stderr),text:''});
      else resolve({text,model:cfg.ui.label});
    });
    child.stdin.end(system+'\n请仅根据下面的材料作答，不调用任何工具，不读写文件，不在输出外加代码围栏。\n\n'+prompt);
  });
  return {done,kill};
}
