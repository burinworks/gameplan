import type { DatabaseSync } from 'node:sqlite';
import { inboxTitle } from './inbox-text.js';
import { taskPhase, type TaskPhase } from './lifecycle.js';
import type { SearchType, TaskStatus } from './types.js';

const TASK_BUCKET: Record<TaskPhase, 'open' | 'review' | 'done'> = { open: 'open', review: 'review', closed: 'done' };

export interface SearchHit {
  type: SearchType;
  id: string;
  title: string;
  project: string;
  path: string;
  projectName?: string;
  taskId?: string;
  milestone?: { id: string; name: string; color: string | null };
  areaColor?: string | null;
  status?: string;
  start?: string | null;
  end?: string | null;
  due?: string | null;
  priority?: string;
  doneBy?: string;
  important?: boolean;
  done?: boolean;
  kind?: string;
  ref?: string | null;
  state?: string | null;
  archived?: boolean;
  demo?: boolean;
  updatedAt?: string;
  score: number;
}

export interface SearchRow {
  type: SearchType;
  id: string;
  title: string;
  slug: string;
  pname: string | null;
  pstatus: string;
  parch: string | null;
  path: string;
  o: number;
  ms_id: string | null;
  ms_name: string | null;
  ms_color: string | null;
  area_color: string | null;
  status: string | null;
  start: string | null;
  end: string | null;
  due: string | null;
  priority: string | null;
  executor: string | null;
  important: number | null;
  done: number | null;
  kind: string | null;
  ref: string | null;
  state: string | null;
  task_id: string | null;
  task_status: string | null;
  updated: string | null;
  legacy: number;
  demo: number;
}

export const TYPE_RANK: Record<SearchType, number> = { task: 0, milestone: 1, todo: 2, project: 3, attachment: 4, inbox: 5 };
const LEGACY_RANK: Record<SearchType, number> = { project: 0, milestone: 1, task: 2, todo: 3, attachment: 4, inbox: 5 };

export function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
}

const ALIVE = (x: string) => `(${x}.archived_at IS NULL OR ${x}.archived_at = p.archived_at)`;
const L = (col: string) => `${col} LIKE :q ESCAPE '\\'`;

export function searchRows(db: DatabaseSync, term: string): SearchRow[] {
  const rows = db
    .prepare(
      `SELECT 'project' AS type, p.id, p.name AS title, p.slug, p.name AS pname, p.status AS pstatus, p.archived_at AS parch, p.name AS path, p.ord AS o,
              NULL AS ms_id, NULL AS ms_name, NULL AS ms_color, NULL AS area_color, p.status AS status, NULL AS start, NULL AS "end", NULL AS due,
              NULL AS priority, NULL AS executor, NULL AS important, NULL AS done, NULL AS kind, NULL AS ref, NULL AS state,
              NULL AS task_id, NULL AS task_status, p.created_at AS updated, 1 AS legacy, p.is_demo AS demo
         FROM projects p WHERE ${L('p.name')} OR ${L('p.slug')}
       UNION ALL
       SELECT 'milestone', m.id, m.name, p.slug, p.name, p.status, p.archived_at, p.name || ' › ' || m.name, m.ord,
              m.id, m.name, m.color, NULL, m.status, m."start", m.due, m.due,
              NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, m.created_at, 1, p.is_demo
         FROM milestones m JOIN projects p ON p.id = m.project_id
         WHERE ${ALIVE('m')} AND ${L('m.name')}
       UNION ALL
       SELECT 'task', t.id, t.title, p.slug, p.name, p.status, p.archived_at, p.name || ' › ' || m.name || ' › ' || t.title, t.ord,
              m.id, m.name, m.color, ar.color, t.status, t."start", t."end", NULL,
              t.priority, t.executor, t.important, NULL, NULL, NULL, NULL, t.id, t.status, t.updated_at,
              CASE WHEN ${L('t.title')} THEN 1 ELSE 0 END, p.is_demo
         FROM tasks t JOIN milestones m ON m.id = t.milestone_id JOIN projects p ON p.id = m.project_id LEFT JOIN areas ar ON ar.id = t.area_id
         WHERE ${ALIVE('t')} AND ${ALIVE('m')} AND (${L('t.title')} OR ${L('t.description')})
       UNION ALL
       SELECT 'todo', d.id, d.title, p.slug, p.name, p.status, p.archived_at, p.name || ' › ' || m.name || ' › ' || t.title || ' › ' || d.title, d.ord,
              m.id, m.name, m.color, ar.color, CASE WHEN d.done = 1 THEN 'done' ELSE 'open' END, t."start", t."end", NULL,
              t.priority, t.executor, t.important, d.done, NULL, NULL, NULL, t.id, t.status, d.done_at, 1, p.is_demo
         FROM todos d JOIN tasks t ON t.id = d.task_id JOIN milestones m ON m.id = t.milestone_id JOIN projects p ON p.id = m.project_id
              LEFT JOIN areas ar ON ar.id = t.area_id
         WHERE d.archived_at IS NULL AND ${ALIVE('t')} AND ${ALIVE('m')} AND ${L('d.title')}
       UNION ALL
       SELECT 'attachment', a.id, COALESCE(a.title, a.url), p.slug, p.name, p.status, p.archived_at, p.name || ' › ' || t.title || ' › ' || COALESCE(a.title, a.url), 0,
              m.id, m.name, m.color, ar.color, t.status, t."start", t."end", NULL,
              t.priority, t.executor, t.important, NULL, a.kind, a.ref, a.state, t.id, t.status, a.at,
              CASE WHEN ${L('a.title')} OR ${L('a.url')} THEN 1 ELSE 0 END, p.is_demo
         FROM attachments a JOIN tasks t ON t.id = a.task_id JOIN milestones m ON m.id = t.milestone_id JOIN projects p ON p.id = m.project_id
              LEFT JOIN areas ar ON ar.id = t.area_id
         WHERE a.archived_at IS NULL AND ${ALIVE('t')} AND ${ALIVE('m')} AND (${L('COALESCE(a.title, a.url)')} OR ${L('a.url')} OR ${L('a.ref')})
       UNION ALL
       SELECT 'inbox', i.id, i.text, '', NULL, 'active', NULL, 'Inbox › ' || i.text, 0,
              NULL, NULL, NULL, NULL, CASE WHEN i.triaged_at IS NULL THEN 'open' ELSE 'done' END, NULL, NULL, NULL,
              NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, i.created_at, CASE WHEN i.triaged_at IS NULL THEN 1 ELSE 0 END, i.is_demo
         FROM inbox_items i WHERE i.archived_at IS NULL AND ${L('i.text')}`,
    )
    .all({ q: likePattern(term) }) as unknown as SearchRow[];
  return rows.map((r) => {
    if (r.type !== 'inbox') return r;
    const title = inboxTitle(r.title).slice(0, 80);
    return { ...r, title, path: `Inbox › ${title}` };
  });
}

export function bucket(r: SearchRow): 'open' | 'review' | 'done' {
  switch (r.type) {
    case 'task':
    case 'attachment':
      return TASK_BUCKET[taskPhase(r.task_status as TaskStatus)];
    case 'todo':
      return r.done ? 'done' : 'open';
    case 'milestone':
      return r.status === 'done' ? 'done' : 'open';
    case 'project':
      return r.status === 'done' || r.status === 'dropped' ? 'done' : 'open';
    case 'inbox':
      return r.status === 'done' ? 'done' : 'open';
  }
}

function wordStart(t: string, q: string): boolean {
  for (let i = t.indexOf(q, 1); i > 0; i = t.indexOf(q, i + 1)) if (!/[\p{L}\p{N}]/u.test(t[i - 1]!)) return true;
  return false;
}

export function scoreOf(r: SearchRow, term: string): number {
  const t = r.title.toLowerCase();
  const q = term.toLowerCase();
  const base = t === q ? 100 : t.startsWith(q) ? 80 : wordStart(t, q) ? 60 : t.includes(q) ? 40 : 20;
  return base + (bucket(r) === 'open' ? 10 : 0) - (r.parch || r.pstatus !== 'active' ? 20 : 0);
}

export function toHit(r: SearchRow, score: number): SearchHit {
  const hit: SearchHit = { type: r.type, id: r.id, title: r.title, project: r.slug, path: r.path, score };
  if (r.pname) hit.projectName = r.pname;
  if (r.type === 'todo' || r.type === 'attachment') hit.taskId = r.task_id!;
  if (r.ms_id && r.type !== 'milestone') hit.milestone = { id: r.ms_id, name: r.ms_name!, color: r.ms_color };
  if (r.type === 'milestone') hit.milestone = { id: r.id, name: r.title, color: r.ms_color };
  if (r.type === 'task' || r.type === 'todo' || r.type === 'attachment') {
    hit.areaColor = r.area_color;
    hit.start = r.start;
    hit.end = r.end;
    hit.priority = r.priority!;
    hit.doneBy = r.executor!;
    hit.important = !!r.important;
  }
  if (r.type === 'milestone') {
    hit.start = r.start;
    hit.due = r.due;
  }
  hit.status = r.type === 'attachment' ? (r.task_status ?? undefined) : (r.status ?? undefined);
  if (r.type === 'todo') hit.done = !!r.done;
  if (r.type === 'attachment') {
    hit.kind = r.kind!;
    hit.ref = r.ref;
    hit.state = r.state;
  }
  if (r.parch) hit.archived = true;
  if (r.demo && (r.type === 'project' || r.type === 'inbox')) hit.demo = true;
  if (r.updated) hit.updatedAt = r.updated;
  return hit;
}

export function relevance(a: { r: SearchRow; score: number }, b: { r: SearchRow; score: number }): number {
  return b.score - a.score || TYPE_RANK[a.r.type] - TYPE_RANK[b.r.type] || a.r.o - b.r.o || a.r.title.localeCompare(b.r.title);
}

export function search(db: DatabaseSync, q: string, opts: { limit?: number; perType?: number; type?: SearchType } = {}): SearchHit[] {
  const term = (q ?? '').trim();
  if (!term) return [];
  const limit = Math.max(1, opts.limit ?? 20);
  const rows = searchRows(db, term).filter((r) => !r.parch);
  if (!opts.perType && !opts.type) {
    const legacy = rows.filter((r) => r.legacy);
    legacy.sort(
      (a, b) =>
        Number(a.pstatus !== 'active') - Number(b.pstatus !== 'active') ||
        LEGACY_RANK[a.type] - LEGACY_RANK[b.type] ||
        a.o - b.o ||
        a.title.localeCompare(b.title),
    );
    return legacy.slice(0, limit).map((r) => toHit(r, scoreOf(r, term)));
  }
  const scored = rows
    .filter((r) => !opts.type || r.type === opts.type)
    .map((r) => ({ r, score: scoreOf(r, term) }))
    .sort(relevance);
  const seen = new Map<SearchType, number>();
  const out: SearchHit[] = [];
  for (const s of scored) {
    const n = seen.get(s.r.type) ?? 0;
    if (opts.perType && n >= opts.perType) continue;
    seen.set(s.r.type, n + 1);
    out.push(toHit(s.r, s.score));
    if (out.length >= limit) break;
  }
  return out;
}
