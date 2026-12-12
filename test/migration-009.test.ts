import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db/open.js';
import { getSettings } from '../src/domain/settings.js';

function v8With(rows: Record<string, unknown>): string {
  const path = join(mkdtempSync(join(tmpdir(), 'gp-m9-')), 'g.db');
  openDb(path).close();
  const db = new DatabaseSync(path);
  db.exec('PRAGMA user_version = 8');
  for (const [k, v] of Object.entries(rows)) db.prepare('INSERT OR REPLACE INTO settings (key, value_json) VALUES (?, ?)').run(k, JSON.stringify(v));
  db.close();
  return path;
}

describe('migration 009: one switch and one time for reminders and the summary', () => {
  it('reminders off and no summary → the switch is off; the reminder time carries over', () => {
    const db = openDb(v8With({ notify_due: 'off', notify_due_time: '07:15' }));
    expect(getSettings(db)).toMatchObject({ notify_daily: false, notify_time: '07:15', notify_due: 'day' });
    expect(db.prepare("SELECT key FROM settings WHERE key IN ('notify_digest', 'notify_digest_time', 'notify_due_time')").all()).toEqual([]);
  });

  it('a summary that was on keeps the switch on and uses its time when reminders were off', () => {
    const db = openDb(v8With({ notify_due: 'off', notify_digest: true, notify_digest_time: '08:30' }));
    expect(getSettings(db)).toMatchObject({ notify_daily: true, notify_time: '08:30' });
  });

  it.each([
    ['s', 90],
    ['m', 100],
    ['l', 110],
  ])('text size %s becomes a %s percent interface scale', (size, scale) => {
    const db = openDb(v8With({ text_size: size }));
    expect(getSettings(db).ui_scale).toBe(scale);
    expect(db.prepare("SELECT key FROM settings WHERE key = 'text_size'").all()).toEqual([]);
  });

  it('day-before reminders stay as they were', () => {
    const db = openDb(v8With({ notify_due: 'day_before' }));
    expect(getSettings(db)).toMatchObject({ notify_daily: true, notify_due: 'day_before', notify_time: '09:00' });
  });
});
