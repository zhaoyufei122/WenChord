// 新的启动项和端口独立。旧项目只就地读取，不在启动时复制或迁移。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const NAME = '问弦 WenChord';
export const APP = 'wenchord';
export const ID = 'local.wenchord';
export const ENV = ['WENCHORD_HOME', 'WENCHORD_PORT', 'VIBE_LEARNING_HOME', 'VIBE_LEARNING_PORT', 'VISUAL_LEARNING_HOME', 'VISUAL_LEARNING_PORT'];
export function servicePort(env=process.env) {
  return Number(env.WENCHORD_PORT || env.VIBE_LEARNING_PORT || env.VISUAL_LEARNING_PORT) || 4186;
}
export function dataDir(env=process.env, home=os.homedir()) {
  const explicit = env.WENCHORD_HOME || env.VIBE_LEARNING_HOME || env.VISUAL_LEARNING_HOME;
  if (explicit) return explicit;
  const fresh = path.join(home,'.wenchord');
  const previous = path.join(home,'.vibe-learning');
  return fs.existsSync(fresh) || !fs.existsSync(previous) ? fresh : previous;
}

export function endpoint(env=process.env) {
  const HOST = '127.0.0.1';
  const PORT = servicePort(env);
  return { HOST, PORT, BASE: 'http://' + HOST + ':' + PORT };
}
