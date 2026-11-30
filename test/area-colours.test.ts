import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db/open.js';
import { MILESTONE_PALETTE } from '../src/domain/store.js';
import { setup, YOU } from './helpers.js';

const [C0, C1, C2] = MILESTONE_PALETTE;

describe('area colours', () => {
  it('a new project gives each area without a colour the next unused palette colour', () => {
    const { store } = setup();
    const p = store.createProject(YOU, { name: 'P', areas: [{ name: 'AI' }, { name: 'Design', color: C0 }, { name: 'Ops' }] });
    expect(p.areas.map((a) => [a.name, a.color])).toEqual([
      ['AI', C1],
      ['Design', C0],
      ['Ops', C2],
    ]);
  });

  it('an area added in project settings without a colour takes the next unused one; explicit colours stay', () => {
    const { store } = setup();
    const p = store.createProject(YOU, { name: 'P', areas: [{ name: 'AI' }] });
    const ai = p.areas[0]!;
    const out = store.configureProject(YOU, 'p', { areas: [{ id: ai.id, name: 'AI' }, { name: 'Test2' }, { name: 'Pink', color: '#D76FAD' }, { name: 'Null', color: null }] });
    expect(out.areas.map((a) => [a.name, a.color])).toEqual([
      ['AI', C0],
      ['Test2', C1],
      ['Pink', '#D76FAD'],
      ['Null', C2],
    ]);
  });

  it('templates hand out colours to their areas', () => {
    const { store } = setup();
    const p = store.createProject(YOU, { name: 'R', template: 'report' });
    expect(p.areas.every((a) => /^#[0-9A-F]{6}$/i.test(a.color ?? ''))).toBe(true);
    expect(new Set(p.areas.map((a) => a.color)).size).toBe(p.areas.length);
  });
});

describe('migration 005 backfills area colours', () => {
  it('gives null area colours the palette in order within each project, keeping set ones', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'gp-m5-')), 'g.db');
    const db = new DatabaseSync(path);
    const dir = new URL('../migrations/', import.meta.url);
    for (const f of readdirSync(dir).filter((f) => /^00[1-4]_/.test(f)).sort()) {
      db.exec('BEGIN');
      db.exec(readFileSync(new URL(f, dir), 'utf8'));
      db.exec('COMMIT');
    }
    db.exec('PRAGMA user_version = 4');
    db.exec(`INSERT INTO projects(id, slug, name, created_at) VALUES ('prj_1','a','A','2026-11-01'), ('prj_2','b','B','2026-11-01');
      INSERT INTO areas(id, project_id, name, color, ord) VALUES
        ('ar_1','prj_1','First',NULL,0), ('ar_2','prj_1','Second','#123456',1), ('ar_3','prj_1','Test2',NULL,2),
        ('ar_4','prj_2','Only',NULL,0);`);
    db.close();
    const out = openDb(path);
    const rows = out.prepare('SELECT id, color FROM areas ORDER BY id').all() as { id: string; color: string }[];
    expect(rows.map((r) => [r.id, r.color])).toEqual([
      ['ar_1', C0],
      ['ar_2', '#123456'],
      ['ar_3', C2],
      ['ar_4', C0],
    ]);
    out.close();
  });
});
