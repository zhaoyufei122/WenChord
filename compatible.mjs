// 可选的 Chat Completions 后端。只收消息与图片，不注册或执行工具。
export function backendConfig(settings = {}, env = process.env) {
  const kind = env.WENCHORD_PROVIDER || env.VIBE_LEARNING_PROVIDER || settings.provider || 'claude';
  if (kind === 'claude') return { kind, ui: { label:'Claude Code', files:true } };
  if (kind === 'codex') return { kind, ui: {label:'Codex', files:false} };
  if (kind !== 'compatible') throw new Error('未知的模型服务。provider 请选择 claude、codex 或 compatible。');
  const model = String(env.WENCHORD_MODEL || env.VIBE_LEARNING_MODEL || settings.model || '').trim();
  if (!model) throw new Error('请为 compatible 模式设置 model。');
  let url;
  try { url = new URL(env.WENCHORD_BASE_URL || env.VIBE_LEARNING_BASE_URL || settings.baseUrl || 'http://127.0.0.1:11434/v1'); }
  catch { throw new Error('模型服务的 baseUrl 格式不正确。'); }
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash ||
      !(url.protocol === 'https:' || (local && url.protocol === 'http:'))) {
    throw new Error('baseUrl 请使用 HTTPS 或本机 HTTP 地址。请将 API Key 与地址分开填写。');
  }
  url.pathname = url.pathname.replace(/\/+$/, '') + '/chat/completions';
  return {
    kind, model, endpoint: url.href, key: env.WENCHORD_API_KEY || env.VIBE_LEARNING_API_KEY || '',
    ui: { label: (local ? '本机接口' : '远程接口') + ' · ' + model, files:false },
  };
}

const limits = '你只有这次提供的文字和图片，无法调用工具或访问本机文件。不要声称已经打开外部资料或保存文件。开题时 sources 只可为空数组。回答时严格按约定的 JSON 格式输出。';
const failure = (code) => Object.assign(new Error(code), { code });
const httpError = status => [401, 403].includes(status) ? 'session_expired' :
  status === 429 ? 'rate_limited' : status === 413 ? 'prompt_too_large' : 'upstream_error';

// 按 SSE 事件读，多字节字符、空行和 JSON 都可能横跨两次读取。
async function readStream(body, append) {
  const decoder = new TextDecoder();
  let buf = '', data = [], finished = false;
  function event() {
    if (!data.length) return false;
    const raw = data.join('\n').trim();
    data = [];
    if (!raw) return false;
    if (raw === '[DONE]') return true;
    let item;
    try { item = JSON.parse(raw); } catch { throw failure('bad_format'); }
    if (item?.error) throw failure('upstream_error');
    const choice = item?.choices?.[0];
    if (choice?.delta?.content) append(choice.delta.content);
    if (choice?.finish_reason) {
      if (choice.finish_reason !== 'stop') throw failure('upstream_error');
      finished = true;
    }
    return false;
  }
  for await (const bytes of body) {
    buf += decoder.decode(bytes, { stream:true });
    let end;
    while ((end = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, end).replace(/\r$/, '');
      buf = buf.slice(end+1);
      if (!line && event()) return;
      if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
    }
  }
  buf += decoder.decode();
  if (buf.startsWith('data:')) data.push(buf.slice(5).trimStart());
  if (!event() && !finished) throw failure('upstream_error');
}

export function startCompatible(config, { prompt, system, images = [], onDelta = () => {} }, request = fetch) {
  const ctl = new AbortController();
  let text = '';
  const append = part => {
    if (typeof part !== 'string') throw failure('bad_format');
    if (!ctl.signal.aborted) { text += part; onDelta(part); }
  };
  const done = (async () => {
    let timeout = false;
    const timer = setTimeout(() => { timeout = true; ctl.abort(); }, 300000);
    try {
      const content = images.length ? [
        ...images.map(im => ({ type:'image_url', image_url:{ url:'data:' + im.type + ';base64,' + im.data } })),
        { type:'text', text:prompt },
      ] : prompt;
      const headers = { 'Content-Type':'application/json', Accept:'text/event-stream, application/json' };
      if (config.key) headers.Authorization = 'Bearer ' + config.key;
      const r = await request(config.endpoint, {
        method:'POST', headers, signal:ctl.signal, redirect:'error',
        body:JSON.stringify({ model:config.model, stream:true, messages:[
          { role:'system', content:system + '\n' + limits }, { role:'user', content },
        ] }),
      });
      if (!r.ok) throw failure(httpError(r.status));
      if (r.headers.get('content-type')?.includes('application/json')) {
        const choice = (await r.json())?.choices?.[0];
        append(choice?.message?.content);
        if (choice?.finish_reason && choice.finish_reason !== 'stop') throw failure('upstream_error');
      } else await readStream(r.body, append);
      if (!text.trim()) throw failure('bad_format');
      return { text, model:config.model };
    } catch (e) {
      const error = ctl.signal.aborted ? (timeout ? 'network' : 'cancelled') :
        ['bad_format', 'upstream_error', 'session_expired', 'rate_limited', 'prompt_too_large'].includes(e.code) ? e.code : 'network';
      return { error, text };
    } finally { clearTimeout(timer); }
  })();
  return { done, kill: () => ctl.abort() };
}
