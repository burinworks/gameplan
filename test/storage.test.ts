import { chmodSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, statSync, writeFileSync, writeSync, closeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { fixedClock } from '../src/clock.js';
import { openDb } from '../src/db/open.js';
import { finishMove, locateDb, moveDb, optimize, resolveDbPath, storageInfo, verify } from '../src/storage.js';

const tmp = () => mkdtempSync(join(tmpdir(), 'gp-st-'));
const clock = fixedClock('2026-12-09T10:00:00Z');

function fileDb() {
  const dir = tmp();
  const path = join(dir, 'gameplan.db');
  const db = openDb(path);
  return { dir, path, db };
}

describe('storage', () => {
  it('storageInfo sums the database (with -wal) and the backups', () => {
    const { dir, path, db } = fileDb();
    const backups = join(dir, 'backups');
    mkdirSync(backups);
    writeFileSync(join(backups, 'gameplan-2026-12-01.json'), 'x'.repeat(1000));
    const info = storageInfo(db, path, backups);
    expect(info.dbPath).toBe(path);
    expect(info.dbBytes).toBeGreaterThanOrEqual(statSync(path).size);
    expect(info.backupBytes).toBe(1000);
    expect(info.lastVerify).toBeNull();
  });

  it('verify stores OK with time; a corrupt file reports the first error', () => {
    const { path, db } = fileDb();
    expect(verify(db, clock)).toEqual({ ok: true, at: '2026-12-09T10:00:00.000Z' });
    expect(storageInfo(db, path, join(path, '..', 'none')).lastVerify).toEqual({ ok: true, at: '2026-12-09T10:00:00.000Z' });

    const dir = tmp();
    const bad = join(dir, 'bad.db');
    const raw = new DatabaseSync(bad);
    raw.exec('PRAGMA page_size = 4096; CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT); CREATE INDEX t_v ON t(v);');
    const ins = raw.prepare('INSERT INTO t (v) VALUES (?)');
    raw.exec('BEGIN');
    for (let i = 0; i < 3000; i++) ins.run(`row-${i}-${'y'.repeat(50)}`);
    raw.exec('COMMIT');
    raw.close();
    const fd = openSync(bad, 'r+');
    writeSync(fd, Buffer.alloc(4096, 0xab), 0, 4096, 4096 * 5);
    closeSync(fd);
    const opened = new DatabaseSync(bad);
    const res = verify(opened, clock);
    expect(res.ok).toBe(false);
    expect(res.first).toBeTruthy();
  });

  it('optimize shrinks after deletes', () => {
    const { path, db } = fileDb();
    db.exec('CREATE TABLE junk (v TEXT)');
    const ins = db.prepare('INSERT INTO junk (v) VALUES (?)');
    db.exec('BEGIN');
    for (let i = 0; i < 5000; i++) ins.run('z'.repeat(1000));
    db.exec('COMMIT');
    db.exec('DELETE FROM junk');
    const r = optimize(db, path);
    expect(r.after).toBeLessThan(r.before);
  });

  it('moveDb copies, verifies and writes the pointer', () => {
    const { path, db } = fileDb();
    db.exec("INSERT INTO settings (key, value_json) VALUES ('week_start', '\"sun\"')");
    const to = join(tmp(), 'Gameplan Data');
    const pointer = join(tmp(), 'db-location.json');
    expect(moveDb(db, path, to, pointer)).toEqual({ dbPath: join(to, 'gameplan.db') });
    expect(JSON.parse(readFileSync(pointer, 'utf8'))).toEqual({ dbPath: join(to, 'gameplan.db'), previous: path });
    const copy = new DatabaseSync(join(to, 'gameplan.db'), { readOnly: true });
    expect(copy.prepare("SELECT value_json FROM settings WHERE key = 'week_start'").get()).toEqual({ value_json: '"sun"' });
  });

  it('moveDb into a read-only dir throws invalid and writes no pointer', () => {
    const { path, db } = fileDb();
    const ro = tmp();
    chmodSync(ro, 0o500);
    const pointer = join(tmp(), 'db-location.json');
    try {
      expect(() => moveDb(db, path, ro, pointer)).toThrow(/move/i);
      expect(existsSync(pointer)).toBe(false);
      expect(existsSync(join(ro, 'gameplan.db'))).toBe(false);
    } finally {
      chmodSync(ro, 0o700);
    }
  });

  it('moveDb refuses a folder that already has a gameplan.db', () => {
    const { path, db } = fileDb();
    const to = tmp();
    writeFileSync(join(to, 'gameplan.db'), 'other');
    expect(() => moveDb(db, path, to, join(tmp(), 'p.json'))).toThrow(/already/);
    expect(readFileSync(join(to, 'gameplan.db'), 'utf8')).toBe('other');
  });

  it('resolveDbPath refuses to fall back when the moved database is missing', () => {
    const dir = tmp();
    const pointer = join(dir, 'db-location.json');
    writeFileSync(pointer, JSON.stringify({ dbPath: '/Volumes/Gone/gameplan.db' }));
    expect(() => resolveDbPath({}, pointer, join(dir, 'gameplan.db'))).toThrow(/\/Volumes\/Gone\/gameplan.db is not available/);
  });

  it('resolveDbPath: env beats pointer beats fallback; previous is deleted on start', () => {
    const dir = tmp();
    const pointer = join(dir, 'db-location.json');
    const fallback = join(dir, 'gameplan.db');
    expect(resolveDbPath({}, pointer, fallback)).toBe(fallback);
    const moved = join(tmp(), 'gameplan.db');
    writeFileSync(fallback, 'old');
    writeFileSync(`${fallback}-wal`, 'old wal');
    openDb(moved).close();
    writeFileSync(pointer, JSON.stringify({ dbPath: moved, previous: fallback }));
    expect(resolveDbPath({}, pointer, fallback)).toBe(moved);
    expect(resolveDbPath({ GAMEPLAN_DB: '/env/x.db' }, pointer, fallback)).toBe('/env/x.db');
    finishMove(pointer, moved);
    expect(existsSync(fallback)).toBe(false);
    expect(existsSync(`${fallback}-wal`)).toBe(false);
    expect(JSON.parse(readFileSync(pointer, 'utf8'))).toEqual({ dbPath: moved });
  });

  it('locateDb names where the database is: default, pending a move, settled or pinned by the environment', () => {
    const dir = tmp();
    const pointer = join(dir, 'db-location.json');
    const fallback = join(dir, 'gameplan.db');
    expect(locateDb({}, pointer, fallback)).toEqual({ kind: 'default', path: fallback });
    const moved = join(tmp(), 'gameplan.db');
    openDb(moved).close();
    writeFileSync(pointer, JSON.stringify({ dbPath: moved, previous: fallback }));
    expect(locateDb({}, pointer, fallback)).toEqual({ kind: 'pending', path: moved, previous: fallback });
    expect(locateDb({ GAMEPLAN_DB: '/env/x.db' }, pointer, fallback)).toEqual({ kind: 'pinned', path: '/env/x.db' });
    finishMove(pointer, moved);
    expect(locateDb({}, pointer, fallback)).toEqual({ kind: 'settled', path: moved });
  });

});

describe('storage routes', () => {
  it('GET /api/storage, verify, optimize; move returns restart and then refuses writes', async () => {
    const { createApp } = await import('../src/server/app.js');
    const { Store } = await import('../src/domain/store.js');
    const { path, db } = fileDb();
    const store = new Store(db, clock);
    const pointer = join(tmp(), 'db-location.json');
    const app = createApp({ store, db, clock, storage: { dbPath: path, pointerFile: pointer, backupDir: () => join(path, '..', 'backups') } });
    const req = (method: string, url: string, body?: unknown) =>
      app.request(url, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    expect(((await (await req('GET', '/api/storage')).json()) as { dbPath: string }).dbPath).toBe(path);
    expect(await (await req('POST', '/api/storage/verify')).json()).toEqual({ ok: true, at: '2026-12-09T10:00:00.000Z' });
    expect((await req('POST', '/api/storage/optimize')).status).toBe(200);
    expect((await req('POST', '/api/storage/move', { dir: 'relative/path' })).status).toBe(400);
    const to = tmp();
    expect(await (await req('POST', '/api/storage/move', { dir: to })).json()).toEqual({ restart: true, dbPath: join(to, 'gameplan.db') });
    const blocked = await req('POST', '/api/projects', { name: 'Late write' });
    expect(blocked.status).toBe(409);
    expect((await req('GET', '/api/settings')).status).toBe(200);
  });

  it('move is refused while GAMEPLAN_DB pins the database, and writes keep working', async () => {
    const { createApp } = await import('../src/server/app.js');
    const { Store } = await import('../src/domain/store.js');
    const { path, db } = fileDb();
    const pointer = join(tmp(), 'db-location.json');
    const app = createApp({ store: new Store(db, clock), db, clock, storage: { dbPath: path, pointerFile: pointer, backupDir: () => join(path, '..', 'backups'), pinned: true } });
    const post = (url: string, body: unknown) => app.request(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const to = tmp();
    const res = await post('/api/storage/move', { dir: to });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { message: string } }).error.message).toMatch(/GAMEPLAN_DB/);
    expect(existsSync(pointer)).toBe(false);
    expect(existsSync(join(to, 'gameplan.db'))).toBe(false);
    expect((await post('/api/projects', { name: 'Still writable' })).status).toBe(201);
  });
});
