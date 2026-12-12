import type { DatabaseSync } from 'node:sqlite';

export const TABLES = ['projects', 'areas', 'milestones', 'tasks', 'todos', 'dependencies', 'attachments', 'task_log', 'events', 'settings', 'agent_clients', 'day_plan_items', 'inbox_items'] as const;

export function exportJson(db: DatabaseSync): { schemaVersion: number; tables: Record<string, unknown[]> } {
  const schemaVersion = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
  const tables: Record<string, unknown[]> = {};
  for (const t of TABLES) tables[t] = db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all();
  return { schemaVersion, tables };
}

type Row = Record<string, string | number | null> & { id: string };

export function exportMarkdown(db: DatabaseSync, slug?: string): string {
  const projects = (
    slug
      ? db.prepare('SELECT * FROM projects WHERE slug = ? AND archived_at IS NULL').all(slug)
      : db.prepare('SELECT * FROM projects WHERE archived_at IS NULL ORDER BY ord, rowid').all()
  ) as Row[];
  const out: string[] = [];
  for (const p of projects) {
    out.push(`# ${p.name}`, '');
    if (p.status !== 'active') out.push(`Status: ${p.status}`, '');
    const milestones = db.prepare('SELECT * FROM milestones WHERE project_id = ? AND archived_at IS NULL ORDER BY ord, rowid').all(p.id) as Row[];
    for (const m of milestones) {
      out.push(`## ${m.name}${m.due ? ` (${m.due})` : ''}`);
      if (m.description) out.push('', String(m.description));
      out.push('');
      const tasks = db.prepare('SELECT * FROM tasks WHERE milestone_id = ? AND archived_at IS NULL ORDER BY ord, rowid').all(m.id) as Row[];
      for (const t of tasks) {
        const box = t.status === 'done' ? 'x' : t.status === 'cancelled' ? '-' : ' ';
        out.push(`- [${box}] ${t.title}${t.start ? ` (${t.start} → ${t.end})` : ''}`);
        const todos = db.prepare('SELECT * FROM todos WHERE task_id = ? AND archived_at IS NULL ORDER BY ord, rowid').all(t.id) as Row[];
        for (const d of todos) out.push(`  - [${d.done ? 'x' : ' '}] ${d.title}`);
      }
      if (tasks.length) out.push('');
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

const CSV_HEADER = ['project', 'milestone', 'title', 'area', 'start', 'end', 'status', 'priority', 'executor'];

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function exportCsv(db: DatabaseSync): string {
  const rows = db
    .prepare(
      `SELECT p.name AS project, m.name AS milestone, t.title, a.name AS area, t.start, t."end" AS "end", t.status, t.priority, t.executor
       FROM tasks t JOIN milestones m ON m.id = t.milestone_id JOIN projects p ON p.id = m.project_id LEFT JOIN areas a ON a.id = t.area_id
       WHERE t.archived_at IS NULL AND m.archived_at IS NULL AND p.archived_at IS NULL
       ORDER BY p.ord, p.rowid, m.ord, m.rowid, t.ord, t.rowid`,
    )
    .all() as Record<string, unknown>[];
  return [CSV_HEADER.join(','), ...rows.map((r) => CSV_HEADER.map((h) => csvCell(r[h])).join(','))].join('\r\n') + '\r\n';
}
