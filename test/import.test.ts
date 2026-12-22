import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { listBackups, snapshot } from '../src/backup.js';
import { exportCsv, exportJson } from '../src/export.js';
import { importJson, summarize } from '../src/import.js';
import { createApp } from '../src/server/app.js';
import { setup, YOU } from './helpers.js';

function populated() {
  const s = setup();
  s.store.createProject(YOU, { name: 'Site', areas: [{ name: 'Web' }], firstMilestone: { name: 'Beta', start: '2026-11-01', due: '2026-12-31' } });
  const msId = (s.db.prepare('SELECT id FROM milestones').get() as { id: string }).id;
  s.store.createTask(YOU, msId, { title: 'One', start: '2026-12-01', end: '2026-12-02', todos: [{ title: 'a' }] });
  s.store.createTask(YOU, msId, { title: 'Two', start: '2026-12-03', end: '2026-12-04' });
  s.store.setSettings(YOU, { week_start: 'sun' });
  s.db.prepare("INSERT INTO settings (key, value_json) VALUES ('mcp_token', ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json").run(JSON.stringify('secret'));
  return { ...s, msId };
}

const withoutToken = (t: Record<string, unknown[]>) => ({
  ...t,
  settings: (t.settings as { key: string }[]).filter((r) => r.key !== 'mcp_token'),
});

describe('import', () => {
  it('replace round-trips an export exactly (minus mcp_token)', () => {
    const a = populated();
    const data = exportJson(a.db);
    const b = setup();
    b.store.createProject(YOU, { name: 'Will be gone' });
    expect(importJson(b.db, data, 'replace', '2026-11-29')).toEqual({ projects: 1, tasks: 2 });
    expect(withoutToken(exportJson(b.db).tables)).toEqual(withoutToken(data.tables));
    expect(b.db.prepare("SELECT 1 FROM settings WHERE key = 'mcp_token'").get()).toBeUndefined();
  });

  it('merge keeps existing ids and adds the rest', () => {
    const a = populated();
    const data = exportJson(a.db);
    const b = setup();
    b.store.createProject(YOU, { name: 'Mine' });
    importJson(b.db, data, 'merge', '2026-11-29');
    expect((b.db.prepare('SELECT name FROM projects ORDER BY name').all() as { name: string }[]).map((r) => r.name)).toEqual(['Mine', 'Site']);
    const again = importJson(b.db, data, 'merge', '2026-11-29');
    expect(again).toEqual({ projects: 0, tasks: 0 });
    expect((b.db.prepare('SELECT COUNT(*) AS n FROM tasks').get() as { n: number }).n).toBe(2);
  });

  it('a broken row rolls back everything', () => {
    const a = populated();
    const data = exportJson(a.db);
    (data.tables.tasks![0] as { milestone_id: string }).milestone_id = 'nope';
    const b = setup();
    b.store.createProject(YOU, { name: 'Mine' });
    expect(() => importJson(b.db, data, 'replace', '2026-11-29')).toThrow(/invalid|FOREIGN KEY/);
    expect((b.db.prepare('SELECT name FROM projects').all() as { name: string }[]).map((r) => r.name)).toEqual(['Mine']);
    expect((b.db.prepare('SELECT COUNT(*) AS n FROM tasks').get() as { n: number }).n).toBe(0);
  });

  it('refuses a newer schema, unknown tables and unknown columns', () => {
    const { db } = setup();
    expect(() => importJson(db, { schemaVersion: 99, tables: {} }, 'merge', '2026-11-29')).toThrow(/newer/);
    expect(() => importJson(db, { schemaVersion: 7, tables: { nope: [] } }, 'merge', '2026-11-29')).toThrow(/nope/);
    expect(() => importJson(db, { schemaVersion: 7, tables: { projects: [{ id: 'p', 'name; DROP': 1 }] } }, 'merge', '2026-11-29')).toThrow(/column/);
    expect(() => importJson(db, 'hello', 'merge', '2026-11-29')).toThrow(/Gameplan export/);
  });

  it('merge refuses a project whose name is already taken by another project, naming it', () => {
    const a = populated();
    const b = setup();
    b.store.createProject(YOU, { name: 'Site' });
    const before = (b.db.prepare('SELECT COUNT(*) AS n FROM tasks').get() as { n: number }).n;
    expect(() => importJson(b.db, exportJson(a.db), 'merge', '2026-11-29')).toThrow(/"Site" already exists/);
    expect((b.db.prepare('SELECT COUNT(*) AS n FROM tasks').get() as { n: number }).n).toBe(before);
  });

  it('imported settings rows that fail validation or are unknown are dropped', () => {
    const a = populated();
    const data = exportJson(a.db);
    const rows = data.tables.settings as { key: string; value_json: string }[];
    rows.push({ key: 'time_zone', value_json: JSON.stringify('Mars/Olympus') }, { key: 'backup_every', value_json: JSON.stringify('fortnightly') }, { key: 'nonsense', value_json: '1' });
    const b = setup();
    importJson(b.db, data, 'merge', '2026-11-29');
    const keys = (b.db.prepare('SELECT key FROM settings').all() as { key: string }[]).map((r) => r.key);
    expect(keys).not.toContain('nonsense');
    expect(keys).not.toContain('backup_every');
    expect(b.db.prepare("SELECT value_json FROM settings WHERE key = 'time_zone'").get()).toBeUndefined();
    expect(b.db.prepare("SELECT value_json FROM settings WHERE key = 'week_start'").get()).toEqual({ value_json: '"sun"' });
  });

  it('summarize counts projects and tasks', () => {
    const a = populated();
    expect(summarize(exportJson(a.db))).toEqual({ projects: 1, tasks: 2 });
  });
});

describe('restore and import routes', () => {
  const dir = () => mkdtempSync(join(tmpdir(), 'gp-rs-'));
  function app() {
    const a = populated();
    const d = dir();
    let snaps = 0;
    const backups = {
      dir: d,
      last: () => null,
      now: () => {
        snaps += 1;
        snapshot(a.db, d, a.clock, true);
        return null;
      },
      list: () => ({ dir: d, items: listBackups(d) }),
    };
    const http = createApp({ store: a.store, db: a.db, clock: a.clock, backups });
    const req = (method: string, path: string, body?: unknown) =>
      http.request(path, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { ...a, d, req, snaps: () => snaps };
  }

  it('restore rejects ../ file names', async () => {
    const { req } = app();
    expect((await req('POST', `/api/backups/${encodeURIComponent('../gameplan.db')}/restore`)).status).toBe(400);
    expect((await req('GET', `/api/backups/${encodeURIComponent('../x.json')}/summary`)).status).toBe(400);
  });

  it('summary then restore replaces the data and snapshots first', async () => {
    const { req, d, db, snaps } = app();
    const old = setup();
    old.store.createProject(YOU, { name: 'Old world' });
    writeFileSync(join(d, 'gameplan-2026-11-01.json'), JSON.stringify(exportJson(old.db)));
    expect(await (await req('GET', '/api/backups/gameplan-2026-11-01.json/summary')).json()).toEqual({ projects: 1, tasks: 0 });
    const r = await req('POST', '/api/backups/gameplan-2026-11-01.json/restore');
    expect(r.status).toBe(200);
    expect(snaps()).toBe(1);
    expect((db.prepare('SELECT name FROM projects').all() as { name: string }[]).map((p) => p.name)).toEqual(['Old world']);
  });

  it('POST /api/import?mode=replace snapshots first; merge does not', async () => {
    const { req, snaps } = app();
    const other = setup();
    other.store.createProject(YOU, { name: 'Imported' });
    const data = exportJson(other.db);
    expect((await req('POST', '/api/import?mode=merge', data)).status).toBe(200);
    expect(snaps()).toBe(0);
    expect((await req('POST', '/api/import?mode=replace', data)).status).toBe(200);
    expect(snaps()).toBe(1);
    expect((await req('POST', '/api/import?mode=wipe', data)).status).toBe(400);
  });
});

describe('CSV export', () => {
  it('CSV quotes commas and quotes', () => {
    const a = populated();
    a.store.createTask(YOU, a.msId, { title: 'A, "B"', start: '2026-12-05', end: '2026-12-06' });
    const lines = exportCsv(a.db).trimEnd().split('\r\n');
    expect(lines[0]).toBe('project,milestone,title,area,start,end,status,priority,executor');
    expect(lines).toHaveLength(4);
    expect(lines[3]).toContain('"A, ""B"""');
    expect(lines[1]).toMatch(/^Site,Beta,One,/);
  });
});
