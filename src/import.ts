import type { DatabaseSync } from 'node:sqlite';
import { repairMilestoneDates } from './domain/milestone-dates.js';
import { DEFAULTS, validateSettingsPatch } from './domain/settings.js';
import { GameplanError } from './domain/types.js';
import { TABLES } from './export.js';

type Table = (typeof TABLES)[number];
type Data = { schemaVersion: number; tables: Partial<Record<Table, Record<string, unknown>[]>> };
const KEEP_ON_REPLACE: Table[] = ['settings', 'agent_clients'];

function parse(db: DatabaseSync, data: unknown): Data {
  const d = data as { schemaVersion?: unknown; tables?: unknown } | null;
  if (!d || typeof d !== 'object' || typeof d.schemaVersion !== 'number' || !d.tables || typeof d.tables !== 'object') {
    throw new GameplanError('invalid', 'This is not a Gameplan export');
  }
  const current = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
  if (d.schemaVersion > current) throw new GameplanError('invalid', 'This export comes from a newer Gameplan');
  for (const [name, rows] of Object.entries(d.tables as Record<string, unknown>)) {
    if (!(TABLES as readonly string[]).includes(name)) throw new GameplanError('invalid', `Unknown table "${name}"`);
    if (!Array.isArray(rows)) throw new GameplanError('invalid', `Table "${name}" is not a list`);
  }
  return d as Data;
}

export function summarize(data: unknown): { projects: number; tasks: number } {
  const t = (data as Data | null)?.tables ?? {};
  return { projects: t.projects?.length ?? 0, tasks: t.tasks?.length ?? 0 };
}

function validSettingRow(row: { key?: unknown; value_json?: unknown }): boolean {
  if (typeof row.key !== 'string' || row.key === 'mcp_token') return false;
  if (row.key === 'last_verify') return true;
  if (!(row.key in DEFAULTS) || typeof row.value_json !== 'string') return false;
  try {
    validateSettingsPatch({ [row.key]: JSON.parse(row.value_json) });
    return true;
  } catch {
    return false;
  }
}

function refuseCollisions(db: DatabaseSync, tables: Record<string, unknown[]>): void {
  const bySlug = db.prepare('SELECT id FROM projects WHERE slug = ?');
  for (const p of (tables.projects ?? []) as { id?: string; slug?: string; name?: string }[]) {
    const hit = p?.slug ? (bySlug.get(p.slug) as { id: string } | undefined) : undefined;
    if (hit && hit.id !== p.id) throw new GameplanError('conflict', `A project "${p.name ?? p.slug}" already exists. Rename it, or use Replace everything.`);
  }
  const byName = db.prepare('SELECT id FROM areas WHERE project_id = ? AND name = ?');
  for (const a of (tables.areas ?? []) as { id?: string; project_id?: string; name?: string }[]) {
    const hit = a?.project_id && a.name ? (byName.get(a.project_id, a.name) as { id: string } | undefined) : undefined;
    if (hit && hit.id !== a.id) throw new GameplanError('conflict', `An area "${a.name}" already exists in that project. Rename it, or use Replace everything.`);
  }
}

export function importJson(db: DatabaseSync, data: unknown, mode: 'merge' | 'replace', today: string): { projects: number; tasks: number } {
  const d = parse(db, data);
  const columns = new Map(TABLES.map((t) => [t, new Set((db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((c) => c.name))]));
  const counts = { projects: 0, tasks: 0 };
  db.exec('BEGIN IMMEDIATE');
  try {
    if (mode === 'replace') {
      for (const t of [...TABLES].reverse()) if (!KEEP_ON_REPLACE.includes(t)) db.exec(`DELETE FROM ${t}`);
    }
    if (mode === 'merge') refuseCollisions(db, d.tables);
    for (const t of TABLES) {
      const cols = columns.get(t)!;
      for (const row of d.tables[t] ?? []) {
        if (!row || typeof row !== 'object') throw new GameplanError('invalid', `A row in "${t}" is not an object`);
        if (t === 'settings' && !validSettingRow(row as { key?: unknown; value_json?: unknown })) continue;
        const keys = Object.keys(row);
        const bad = keys.find((k) => !cols.has(k));
        if (bad) throw new GameplanError('invalid', `Unknown column "${bad}" in "${t}"`);
        const sql = `INSERT OR IGNORE INTO ${t} (${keys.map((k) => `"${k}"`).join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`;
        const res = db.prepare(sql).run(...(keys.map((k) => row[k]) as (string | number | null)[]));
        if (t === 'projects') counts.projects += Number(res.changes);
        if (t === 'tasks') counts.tasks += Number(res.changes);
      }
    }
    repairMilestoneDates(db, today);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    if (err instanceof GameplanError) throw err;
    throw new GameplanError('invalid', `Import failed: ${(err as Error).message}`);
  }
  return counts;
}
