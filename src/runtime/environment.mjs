import { homedir } from 'node:os';
import { resolve } from 'node:path';
export const NAME = '问弦 WenChord';
export function options(env = process.env) {
  const port = Number(env.WENCHORD_PORT ?? 4196);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new RangeError('WENCHORD_PORT 需要在 1024 至 65535 之间');
  }
  return {
    port,
    origin: 'http://127.0.0.1:' + port,
    directory: resolve(env.WENCHORD_HOME || resolve(homedir(), '.wenchord'))
  };
}
