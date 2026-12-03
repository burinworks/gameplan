import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** What a running engine tells a shell about itself: in engine.json next to the DB, and in its ready line. */
export interface RuntimeInfo {
  port: number;
  pid: number;
  version: string;
  startedAt: string;
}

export const runtimePath = (dbPath: string): string => join(dirname(dbPath), 'engine.json');

/** Writes engine.json atomically (tmp file, then rename) so a reader never sees half a file. */
export function writeRuntime(path: string, info: RuntimeInfo): void {
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(info));
  renameSync(tmp, path);
}

/** Removes engine.json only when it is this engine's: a second engine must not delete the first one's file. */
export function removeRuntime(path: string, pid: number): void {
  try {
    const owner = (JSON.parse(readFileSync(path, 'utf8')) as Partial<RuntimeInfo>).pid;
    if (owner === pid) rmSync(path, { force: true });
  } catch {
    // missing or unreadable: nothing of ours to remove
  }
}

/** One stdout line, printed once listening works, that a shell waits for. */
export const readyLine = (info: RuntimeInfo): string => `GAMEPLAN_READY ${JSON.stringify(info)}`;

/**
 * When the app starts the engine it sets GAMEPLAN_STDIN_LIFELINE=1 and holds the engine's stdin open. If the app dies
 * without stopping the engine (force quit, crash), stdin closes and the engine shuts down instead of running orphaned.
 */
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
