import { existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

export function resolveUiDir(serverDir: string, env: string | undefined): string | undefined {
  const root = join(serverDir, '..', '..');
  const dir = env ?? (basename(root) === 'dist' ? join(root, 'ui') : join(root, 'dist', 'ui'));
  return existsSync(join(dir, 'index.html')) ? dir : undefined;
}
