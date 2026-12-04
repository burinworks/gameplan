import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.js';
import { readyLine, removeRuntime, runtimePath, watchLifeline, writeRuntime, type RuntimeInfo } from '../src/server/runtime.js';
import { setup } from './helpers.js';

const info: RuntimeInfo = { port: 4747, pid: 123, version: '0.1.0', startedAt: '2026-12-03T10:00:00.000Z' };

describe('engine runtime file', () => {
  let dir: string;
  let p: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'gp-rt-'));
    p = join(dir, 'engine.json');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('runtimePath sits next to the DB', () => expect(runtimePath('/x/Gameplan/gameplan.db')).toBe('/x/Gameplan/engine.json'));

  it('writeRuntime then read back', () => {
    writeRuntime(p, info);
    expect(JSON.parse(readFileSync(p, 'utf8'))).toEqual(info);
    expect(existsSync(`${p}.tmp`)).toBe(false);
  });

  it('removeRuntime ignores a file owned by another pid', () => {
    writeRuntime(p, { ...info, pid: 999 });
    removeRuntime(p, 123);
    expect(existsSync(p)).toBe(true);
  });

  it('removeRuntime deletes its own file', () => {
    writeRuntime(p, info);
    removeRuntime(p, info.pid);
    expect(existsSync(p)).toBe(false);
  });

  it('removeRuntime is quiet when the file is missing or broken', () => {
    expect(() => removeRuntime(p, 1)).not.toThrow();
  });

  it('readyLine is one parseable line', () => {
    const l = readyLine(info);
    expect(l.startsWith('GAMEPLAN_READY ')).toBe(true);
    expect(l.includes('\n')).toBe(false);
    expect(JSON.parse(l.slice(15))).toEqual(info);
  });

  it('with the lifeline on, the engine stops when its parent closes stdin', () => {
    const stdin = new PassThrough();
    let stopped = 0;
    expect(watchLifeline(stdin, { GAMEPLAN_STDIN_LIFELINE: '1' }, () => stopped++)).toBe(true);
    stdin.end();
    return new Promise<void>((r) => setImmediate(() => (expect(stopped).toBe(1), r())));
  });

  it('without the lifeline, stdin is left alone', () => {
    const stdin = new PassThrough();
    expect(watchLifeline(stdin, {}, () => {})).toBe(false);
    expect(stdin.listenerCount('end')).toBe(0);
  });

  it('GET /api/info includes pid', async () => {
    const s = setup();
    const app = createApp({ store: s.store, db: s.db, clock: s.clock });
    const r = await app.request('/api/info', { headers: { host: '127.0.0.1:4747' } });
    expect(((await r.json()) as { pid: number }).pid).toBe(process.pid);
  });
});
