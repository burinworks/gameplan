import { mkdtempSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fixedClock } from '../src/clock.js';
import { backupDir, backupTick, lastBackup, listBackups, rotate, scrubTokens, snapshot } from '../src/backup.js';
import { getSettings } from '../src/domain/settings.js';
import { createApp } from '../src/server/app.js';
import { setup, YOU } from './helpers.js';

const dir = () => mkdtempSync(join(tmpdir(), 'gp-bk-'));

describe('backups', () => {
  it('one snapshot per day unless forced', () => {
    const { db, store, clock } = setup();
    const d = dir();
    const a = snapshot(db, d, clock);
    expect(a.endsWith('gameplan-2026-11-26.json')).toBe(true);
    store.createProject(YOU, { name: 'After first' });
    snapshot(db, d, clock);
    expect(readdirSync(d)).toEqual(['gameplan-2026-11-26.json']);
    expect(readFileSync(a, 'utf8')).not.toContain('After first');
    const forced = snapshot(db, d, clock, true);
    expect(forced).not.toBe(a);
    expect(readFileSync(a, 'utf8')).not.toContain('After first');
    expect(readFileSync(forced, 'utf8')).toContain('After first');
  });

  it('a forced (safety or manual) backup never overwrites any file, even twice in one second', () => {
    const { db, clock } = setup();
    const d = dir();
    snapshot(db, d, clock);
    const one = snapshot(db, d, clock, true);
    const two = snapshot(db, d, clock, true);
    expect(new Set([one, two]).size).toBe(2);
    expect(readdirSync(d)).toHaveLength(3);
    expect(listBackups(d).map((b) => b.file)).toHaveLength(3);
  });

  it('snapshots never contain the MCP token', () => {
    const { db, clock } = setup();
    db.prepare("INSERT INTO settings (key, value_json) VALUES ('mcp_token', ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json").run(JSON.stringify('secret-token-123456'));
    const d = dir();
    expect(readFileSync(snapshot(db, d, clock), 'utf8')).not.toContain('secret-token-123456');
    expect(readFileSync(snapshot(db, d, clock, true), 'utf8')).not.toContain('mcp_token');
  });

  it('scrubTokens removes the MCP token from existing backups and keeps their dates', () => {
    const d = dir();
    const f = join(d, 'gameplan-2026-11-01.json');
    writeFileSync(f, JSON.stringify({ schema: 7, tables: { settings: [{ key: 'mcp_token', value_json: '"old-secret-token-1"' }, { key: 'week_start', value_json: '"sun"' }] } }));
    const when = new Date('2026-11-01T08:00:00Z');
    utimesSync(f, when, when);
    expect(scrubTokens(d)).toBe(1);
    const body = readFileSync(f, 'utf8');
    expect(body).not.toContain('old-secret-token-1');
    expect(body).toContain('week_start');
    expect(listBackups(d)[0]!.at).toBe(when.toISOString());
    expect(scrubTokens(d)).toBe(0);
  });

  it('uses the configured time zone for the file date', () => {
    const { db } = setup();
    const d = dir();
    expect(snapshot(db, d, fixedClock('2026-11-25T23:30:00Z')).endsWith('gameplan-2026-11-26.json')).toBe(true);
  });

  it('rotates to the newest 30', () => {
    const d = dir();
    for (let i = 1; i <= 32; i++) writeFileSync(join(d, `gameplan-2026-10-${String(i).padStart(2, '0')}.json`.replace('2026-10-32', '2026-11-01')), '{}');
    writeFileSync(join(d, 'notes.txt'), 'keep me');
    rotate(d, 30);
    const left = readdirSync(d).sort();
    expect(left.length).toBe(31);
    expect(left).toContain('notes.txt');
    expect(left).not.toContain('gameplan-2026-10-01.json');
    expect(left).not.toContain('gameplan-2026-10-02.json');
    expect(lastBackup(d)!.file).toBe('gameplan-2026-11-01.json');
  });

  it('lastBackup is null for an empty dir; snapshot has all 13 tables', () => {
    const { db, clock } = setup();
    const d = dir();
    expect(lastBackup(d)).toBeNull();
    expect(lastBackup(join(d, 'missing'))).toBeNull();
    const f = snapshot(db, d, clock);
    expect(Object.keys(JSON.parse(readFileSync(f, 'utf8')).tables).length).toBe(13);
    expect(lastBackup(d)).toEqual(expect.objectContaining({ file: 'gameplan-2026-11-26.json' }));
  });
});

describe('backup schedule', () => {
  const clockAt = (iso: string) => fixedClock(iso);

  it('weekly: no new snapshot until 7 days after the newest', () => {
    const { db, store } = setup();
    store.setSettings(YOU, { backup_every: 'weekly' });
    const d = dir();
    expect(backupTick(db, d, clockAt('2026-11-26T09:00:00Z'))).toBe(true);
    expect(backupTick(db, d, clockAt('2026-11-30T09:00:00Z'))).toBe(false);
    expect(backupTick(db, d, clockAt('2026-12-03T08:59:00Z'))).toBe(false);
    expect(backupTick(db, d, clockAt('2026-12-03T09:00:00Z'))).toBe(true);
    expect(listBackups(d).map((b) => b.file)).toEqual(['gameplan-2026-12-03.json', 'gameplan-2026-11-26.json']);
  });

  it('hourly names carry the hour', () => {
    const { db, store } = setup();
    store.setSettings(YOU, { backup_every: 'hourly' });
    const d = dir();
    backupTick(db, d, clockAt('2026-11-26T09:00:00Z'));
    backupTick(db, d, clockAt('2026-11-26T10:00:00Z'));
    expect(listBackups(d).map((b) => b.file)).toEqual(['gameplan-2026-11-26T12.json', 'gameplan-2026-11-26T11.json']);
  });

  it('off: never snapshots; keep=10 rotates to 10', () => {
    const { db, store } = setup();
    const d = dir();
    store.setSettings(YOU, { backup_every: 'off' });
    expect(backupTick(db, d, clockAt('2026-11-26T09:00:00Z'))).toBe(false);
    expect(readdirSync(d)).toEqual([]);
    for (let i = 1; i <= 12; i++) {
      const f = join(d, `gameplan-2026-10-${String(i).padStart(2, '0')}.json`);
      writeFileSync(f, '{}');
      const at = new Date(`2026-10-${String(i).padStart(2, '0')}T09:00:00Z`);
      utimesSync(f, at, at);
    }
    store.setSettings(YOU, { backup_every: 'daily', backup_keep: 10 });
    backupTick(db, d, clockAt('2026-11-26T09:00:00Z'));
    expect(listBackups(d)).toHaveLength(10);
    expect(listBackups(d)[0]!.file).toBe('gameplan-2026-11-26.json');
  });

  it('backup_dir moves new snapshots to the chosen folder', () => {
    const { db, store } = setup();
    const chosen = dir();
    expect(backupDir(getSettings(db), '/data/gp/gameplan.db')).toBe('/data/gp/backups');
    store.setSettings(YOU, { backup_dir: chosen });
    expect(backupDir(getSettings(db), '/data/gp/gameplan.db')).toBe(chosen);
    backupTick(db, backupDir(getSettings(db), '/data/gp/gameplan.db'), clockAt('2026-11-26T09:00:00Z'));
    expect(readdirSync(chosen)).toEqual(['gameplan-2026-11-26.json']);
  });

  it('GET /api/backups lists newest first with sizes', async () => {
    const { db, store, clock } = setup();
    const d = dir();
    writeFileSync(join(d, 'gameplan-2026-11-20.json'), '{"a":1}');
    snapshot(db, d, clock);
    const app = createApp({ store, db, clock, backups: { last: () => lastBackup(d), now: () => null, list: () => ({ dir: d, items: listBackups(d) }) } });
    const res = await app.request('/api/backups');
    const body = (await res.json()) as { dir: string; items: { file: string; at: string; bytes: number }[] };
    expect(body.dir).toBe(d);
    expect(body.items.map((b) => b.file)).toEqual(['gameplan-2026-11-26.json', 'gameplan-2026-11-20.json']);
    expect(body.items[1]!.bytes).toBe(7);
  });
});
