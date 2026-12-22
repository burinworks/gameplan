import type { DatabaseSync } from 'node:sqlite';
import { addDays } from '../clock.js';
import { GameplanError } from './types.js';

const DEFAULT_DAYS = 14;
const BROKEN = '("start" IS NULL OR due IS NULL OR "start" >= due)';

export function checkMilestoneDates(start: string | null, due: string | null): void {
  if (start === null || due === null) throw new GameplanError('invalid', 'A milestone needs a start and a due date');
  if (start >= due) throw new GameplanError('invalid', 'Start must be before the due date');
}

export function brokenMilestones(db: DatabaseSync): number {
  return Number((db.prepare(`SELECT count(*) AS n FROM milestones WHERE ${BROKEN}`).get() as { n: number }).n);
}

interface Row {
  id: string;
  project_id: string;
  start: string | null;
  due: string | null;
  status: string;
  archived_at: string | null;
  created_at: string;
  first: string | null;
  last: string | null;
}

const later = (a: string, b: string | null): string => (b !== null && b > a ? b : a);

function rangeFor(m: Row, previousDue: string | null, today: string): { start: string; due: string } {
  const done = m.status === 'done';
  if (m.start !== null && m.due !== null) return { start: m.start, due: m.start < m.due ? m.due : addDays(m.start, 1) };
  if (m.start !== null) {
    if (m.last !== null && m.last > m.start) return { start: m.start, due: m.last };
    return { start: m.start, due: done ? addDays(m.start, 1) : addDays(later(today, m.start), DEFAULT_DAYS) };
  }
  if (m.due !== null) {
    if (m.first !== null && m.first < m.due) return { start: m.first, due: m.due };
    const next = previousDue === null ? null : addDays(previousDue, 1);
    return { start: next !== null && next < m.due ? next : addDays(m.due, -DEFAULT_DAYS), due: m.due };
  }
  if (m.first !== null && m.last !== null) return { start: m.first, due: m.last > m.first ? m.last : addDays(m.first, 1) };
  if (done) {
    const created = m.created_at.slice(0, 10);
    return { start: addDays(created, -1), due: created };
  }
  const start = later(today, previousDue === null ? null : addDays(previousDue, 1));
  return { start, due: addDays(start, DEFAULT_DAYS) };
}

export function repairMilestoneDates(db: DatabaseSync, today: string): number {
  if (!brokenMilestones(db)) return 0;
  const rows = db
    .prepare(
      `SELECT m.id, m.project_id, m."start", m.due, m.status, m.archived_at, m.created_at, min(t."start") AS first, max(t."end") AS last
       FROM milestones m LEFT JOIN tasks t ON t.milestone_id = m.id AND t.archived_at IS NULL
       GROUP BY m.id ORDER BY m.project_id, m.ord, m.rowid`,
    )
    .all() as unknown as Row[];
  const update = db.prepare('UPDATE milestones SET "start" = ?, due = ? WHERE id = ?');
  let repaired = 0;
  let project = '';
  let previousDue: string | null = null;
  for (const m of rows) {
    if (m.project_id !== project) {
      project = m.project_id;
      previousDue = null;
    }
    const r = rangeFor(m, previousDue, today);
    if (r.start !== m.start || r.due !== m.due) {
      update.run(r.start, r.due, m.id);
      repaired++;
    }
    if (m.archived_at === null) previousDue = later(r.due, previousDue);
  }
  return repaired;
}
