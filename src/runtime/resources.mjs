import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
export const appDir = fileURLToPath(new URL('../../', import.meta.url));
export const sourceFile = (...names) => join(appDir, 'src', ...names);
export const resource = (...names) => readFileSync(sourceFile(...names), 'utf8');
