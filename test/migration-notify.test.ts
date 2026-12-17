import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db/open.js';
import { getSettings } from '../src/domain/settings.js';

function dbAt(version: number, rows: Record<string, unknown>): string {
  const path = join(mkdtempSync(join(tmpdir(), 'gp-mn-')), 'g.db');
  openDb(path).close();
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA user_version = ${version}`);
  if (version < 11) db.exec('ALTER TABLE projects DROP COLUMN is_demo; ALTER TABLE inbox_items DROP COLUMN is_demo');
  for (const [k, v] of Object.entries(rows)) db.prepare('INSERT OR REPLACE INTO settings (key, value_json) VALUES (?, ?)').run(k, JSON.stringify(v));
  db.close();
  return path;
}

const keys = (db: DatabaseSync, names: string[]) =>
  (db.prepare(`SELECT key FROM settings WHERE key IN (${names.map(() => '?').join(',')})`).all(...names) as { key: string }[]).map((r) => r.key);

describe('migration 009: reminders and the summary keep their own switch and time', () => {
  it('reminders that were off stay off; their time carries over', () => {
    const db = openDb(dbAt(8, { notify_due: 'off', notify_due_time: '07:15' }));
    expect(getSettings(db)).toMatchObject({ notify_reminders: false, notify_reminders_time: '07:15', notify_due: 'day' });
  });

  it('the summary keeps its switch and time', () => {
    const db = openDb(dbAt(8, { notify_digest: true, notify_digest_time: '08:00' }));
    expect(getSettings(db)).toMatchObject({ notify_reminders: true, notify_summary: true, notify_summary_time: '08:00' });
  });

  it('day-before reminders stay as they were; old keys and text size are dropped', () => {
    const db = openDb(dbAt(8, { notify_due: 'day_before', text_size: 'l' }));
    expect(getSettings(db)).toMatchObject({ notify_reminders: true, notify_due: 'day_before', notify_summary: false });
    expect(keys(db, ['notify_digest', 'notify_digest_time', 'notify_due_time', 'text_size'])).toEqual([]);
  });
});

describe('migration 010: the combined switch splits back into two blocks', () => {
  it('copies the one switch, time and project list into both blocks', () => {
    const db = openDb(dbAt(9, { notify_daily: false, notify_time: '07:45', notify_excluded_projects: ['p1'] }));
    expect(getSettings(db)).toMatchObject({
      notify_reminders: false,
      notify_reminders_time: '07:45',
      notify_reminders_excluded: ['p1'],
      notify_summary: false,
      notify_summary_time: '07:45',
      notify_summary_excluded: ['p1'],
    });
    expect(keys(db, ['notify_daily', 'notify_time', 'notify_excluded_projects'])).toEqual([]);
  });

  it('a database without the combined keys is left alone', () => {
    const db = openDb(dbAt(9, { notify_summary: true }));
    expect(getSettings(db)).toMatchObject({ notify_summary: true, notify_summary_time: '08:30' });
  });
});
