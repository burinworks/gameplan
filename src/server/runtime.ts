import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export interface RuntimeInfo {
  port: number;
  pid: number;
  version: string;
  startedAt: string;
}

export const runtimePath = (dbPath: string): string => join(dirname(dbPath), 'engine.json');

export function writeRuntime(path: string, info: RuntimeInfo): void {
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(info));
  renameSync(tmp, path);
}

export function removeRuntime(path: string, pid: number): void {
  try {
    const owner = (JSON.parse(readFileSync(path, 'utf8')) as Partial<RuntimeInfo>).pid;
    if (owner === pid) rmSync(path, { force: true });
  } catch {
  }
}

export const readyLine = (info: RuntimeInfo): string => `GAMEPLAN_READY ${JSON.stringify(info)}`;

export function watchLifeline(stdin: NodeJS.ReadableStream, env: NodeJS.ProcessEnv, onClosed: () => void): boolean {
  if (env.GAMEPLAN_STDIN_LIFELINE !== '1') return false;
  let fired = false;
  const once = () => {
    if (!fired) (fired = true), onClosed();
  };
  stdin.on('end', once);
  stdin.on('close', once);
  stdin.resume();
  return true;
}
