import { randomUUID } from 'node:crypto';
import { startCompatible } from './chat-completions.mjs';
import { startTextClient } from './providers.mjs';
import { startClaude } from './terminal.mjs';
import { resource } from '../runtime/resources.mjs';
import { parents, short, Notice, now } from '../core/notebooks.mjs';
import { normalizeSketch, sketchPrompt } from '../ui/illustrations.mjs';
const directions = {
  learn: '继续当前主线',
  aside: '只解决所选片段的疑问',
  teach: '听学生复述并给出反馈',
  practice: '根据已学内容出一道变式题',
  outline: '基于目标和起点规划小课，每节有一个可检验的目标'
};
const instruction = resource('ai', 'prompts', 'coach.md');
const brief = card => ({
  question: card.question.slice(0, 650),
  response: card.blocks.map(b => b?.md || b?.title || b?.alt || '').join(' ').slice(0, 1150)
});
export function compose(book, data) {
  const question = short(data.question, 8000);
  if (!question) throw new Notice('请输入问题');
  const mode = Object.hasOwn(directions, data.mode) ? data.mode : 'learn';
  const lineage = parents(book, data.parent);
  if (data.parent && !lineage.length) throw new Notice('原问题不存在');
  const context = lineage.length ? lineage.slice(-4) : book.cards.filter(c => !c.parent).slice(-4);
  const quote = short(data.quote, 2200);
  const card = {
    id: randomUUID(),
    question,
    mode,
    quote,
    parent: lineage.at(-1)?.id || null,
    at: now(),
    rating: 0
  };
  const request = {
    goal: book.goal || book.title,
    level: book.foundation,
    previous: context.map(brief),
    quote,
    question,
    task: directions[mode]
  };
  const selected = new Set(Array.isArray(data.sourceIds) ? data.sourceIds : []);
  const sources = book.sources.filter(s => s.text && (selected.has(s.id) || data.useSources === true));
  if (sources.length) {
    sources.sort((a, b) => Number(selected.has(b.id)) - Number(selected.has(a.id)));
    request.readings = sources.slice(0, 12).map(s => ({
      name: s.name,
      text: s.text.slice(0, 3200)
    }));
  }
  const images = (data.images || []).map(parseImage);
  if (images.length > 4) throw new Notice('每次最多使用四张图片');
  if (images.length) card.images = data.images;
  const drawing = book.cards.length ? '' : '\n可在 illustration 字段附一张主题插画。' + sketchPrompt;
  return {
    card,
    system: instruction + drawing,
    prompt: JSON.stringify(request),
    images
  };
}
function parseImage(value) {
  if (typeof value !== 'string' || value.length > 4200000) throw new Notice('请将图片缩小到 3 MB 以内');
  const match = value.match(/^data:(image\/(?:png|jpeg|webp));base64,([a-zA-Z0-9+/]+=*)$/);
  if (!match) throw new Notice('需要 PNG、JPEG 或 WebP 图片');
  return {
    type: match[1],
    data: match[2]
  };
}
export function decode(text) {
  const input = short(text, 180000);
  if (!input) throw new Notice('模型没有返回正文');
  let result;
  try {
    result = JSON.parse(input.replace(/^~~~(?:json)?\s*|\s*~~~$/gi, '').replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, ''));
  } catch {
    return {
      blocks: [{
        t: 'text',
        md: input
      }]
    };
  }
  if (!result || typeof result !== 'object') return {
    blocks: [{
      t: 'text',
      md: input
    }]
  };
  const blocks = [];
  const prose = s => {
    if (short(s, 16000)) blocks.push({
      t: 'text',
      md: short(s, 16000)
    });
  };
  prose(result.lead);
  const list = (key, max = 12) => Array.isArray(result[key]) ? result[key].slice(0, max) : [];
  const course = list('syllabus', 8).map(x => short(x, 120)).filter(Boolean);
  if (course.length) blocks.push({
    kind: 'course',
    items: course
  });
  const steps = list('steps').map(step => typeof step === 'string' ? {
    md: step
  } : {
    title: short(step?.caption, 120),
    md: short(step?.explanation, 6000),
    tex: short(step?.math, 3000)
  }).filter(step => step.md || step.tex);
  if (steps.length) blocks.push({
    kind: 'steps',
    title: short(result.title, 90),
    steps
  });
  const pairs = list('pairs').filter(x => Array.isArray(x) && x.length === 2).map(p => p.map(s => short(s, 800)));
  if (pairs.length) blocks.push({
    kind: 'pairs',
    pairs
  });
  const g = result.graph;
  if (g && short(g.formula, 200) && Number.isFinite(g.start) && Number.isFinite(g.end) && g.start < g.end) {
    blocks.push({
      kind: 'plot',
      curves: [{
        f: g.formula
      }],
      x: {
        min: g.start,
        max: g.end
      }
    });
  }
  if (short(result.check, 1400)) blocks.push({
    kind: 'check',
    md: short(result.check, 1400)
  });
  if (!blocks.length) prose(result.answer || result.text || input);
  return {
    title: short(result.title, 80),
    area: short(result.area, 60),
    blocks,
    illustration: normalizeSketch(result.illustration)
  };
}
export function classify(message) {
  if (/401|403|log.?in|credential|authoriz|authentication|invalid.*key/i.test(message)) return 'session_expired';
  if (/429|limit|quota/i.test(message)) return 'rate_limited';
  if (/network|timeout|ENET|ECONN|fetch failed|connect/i.test(message)) return 'network';
  return 'upstream_error';
}
export function runModel(connection, request) {
  if (!connection?.ready) throw new Notice('请先选择可以使用的 AI');
  switch (connection.kind) {
    case 'compatible':
      return startCompatible(connection, request);
    case 'claude':
      return startClaude(connection, request, classify);
    default:
      if (request.images?.length) throw new Notice('这个文字连接不支持图片，请选择支持图片的模型');
      return startTextClient(connection, request, classify);
  }
}
const messages = {
  session_expired: '需要重新登录客户端或检查密钥',
  network: '未连上模型，请检查网络或代理',
  rate_limited: '模型额度不足或请求过于频繁',
  cancelled: '已停止',
  no_cli: '找不到本机客户端',
  prompt_too_large: '材料过多，请精简后重试',
  bad_format: '无法解析模型的响应'
};
export class Workbench {
  #tasks = new Map();
  constructor(library, models, launch = runModel) {
    this.library = library;
    this.models = models;
    this.launch = launch;
  }
  ask(project, input) {
    const snapshot = this.library.get(project);
    const connection = this.models.get(input.connection || undefined);
    const {
      card,
      ...request
    } = compose(snapshot, input);
    const task = {
      id: card.id,
      project,
      question: card.question,
      mode: card.mode,
      parent: card.parent,
      phase: 'pending'
    };
    const job = this.launch(connection, request);
    task.label = connection.ui.label;
    this.#tasks.set(task.id, {
      task,
      stop: job.kill
    });
    // 仅成功的任务可以提交。不同请求使用独立的模型、上下文和取消句柄。
    const settled = job.done.then(response => {
      if (task.phase !== 'pending') return;
      if (response.error) throw new Notice(messages[response.error] || '连接失败，请在 AI 面板测试后重试');
      const answer = decode(response.text);
      this.library.edit(project, book => {
        if (!snapshot.cards.length && !book.cards.length) {
          if (answer.title && snapshot.title === book.title) book.title = answer.title;
          if (answer.area && snapshot.area === book.area) book.area = answer.area;
          if (answer.illustration) book.illustration = answer.illustration;
        }
        book.cards.push({
          ...card,
          blocks: answer.blocks,
          model: task.label,
          at: now()
        });
      });
      task.phase = 'done';
    }).catch(err => {
      if (task.phase === 'pending') {
        task.phase = 'failed';
        task.message = err instanceof Notice ? err.message : '未能保存回答，请检查可用空间';
      }
    }).finally(() => {
      const timer = setTimeout(() => this.#tasks.delete(task.id), 300000);
      timer.unref();
    });
    return {
      task: {
        ...task
      },
      settled
    };
  }
  all() {
    return [...this.#tasks.values()].map(({
      task
    }) => ({
      ...task
    }));
  }
  cancel(id) {
    const record = this.#tasks.get(id);
    if (record?.task.phase === 'pending') {
      record.task.phase = 'cancelled';
      record.stop();
    }
    return {
      ok: true
    };
  }
}
