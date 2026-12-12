import type { DatabaseSync } from 'node:sqlite';
import { addDays, type Clock } from './clock.js';
import { getSettings, type Settings } from './domain/settings.js';
import { TABLES } from './export.js';

export type MaintenanceJob = (db: DatabaseSync, today: string, s: Settings) => void;

const HOUR_MS = 3_600_000;

export function purgeInbox(db: DatabaseSync, today: string, days: number): number {
  if (days <= 0) return 0;
  const cutoff = addDays(today, -days);
  const r = db
    .prepare(
      `DELETE FROM inbox_items
       WHERE (triaged_at IS NOT NULL AND substr(triaged_at, 1, 10) < ?)
          OR (archived_at IS NOT NULL AND substr(archived_at, 1, 10) < ?)`,
    )
    .run(cutoff, cutoff);
  return Number(r.changes);
}

export function purgeArchivedProjects(db: DatabaseSync, today: string, days: number): number {
  if (days <= 0) return 0;
  const cutoff = addDays(today, -days);
  const ids = (db.prepare('SELECT id FROM projects WHERE archived_at IS NOT NULL AND substr(archived_at, 1, 10) < ?').all(cutoff) as { id: string }[]).map((r) => r.id);
  if (!ids.length) return 0;
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const id of ids) {
      const ms = "SELECT id FROM milestones WHERE project_id = ?";
      const ts = `SELECT id FROM tasks WHERE milestone_id IN (${ms})`;
      db.prepare(`DELETE FROM todos WHERE task_id IN (${ts})`).run(id);
      db.prepare(`DELETE FROM attachments WHERE task_id IN (${ts})`).run(id);
      db.prepare(`DELETE FROM task_log WHERE task_id IN (${ts})`).run(id);
      db.prepare(`DELETE FROM day_plan_items WHERE task_id IN (${ts})`).run(id);
      db.prepare(`DELETE FROM dependencies WHERE from_task_id IN (${ts}) OR to_task_id IN (${ts}) OR to_milestone_id IN (${ms})`).run(id, id, id);
      db.prepare(`DELETE FROM tasks WHERE milestone_id IN (${ms})`).run(id);
      db.prepare('DELETE FROM milestones WHERE project_id = ?').run(id);
      db.prepare('DELETE FROM areas WHERE project_id = ?').run(id);
      db.prepare('DELETE FROM events WHERE project_id = ?').run(id);
      db.prepare('DELETE FROM projects WHERE id = ?').run(id);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return ids.length;
}

export function purgeAgentActivity(db: DatabaseSync, today: string, days: number): number {
  if (days <= 0) return 0;
  const cutoff = addDays(today, -days);
  const ev = db.prepare("DELETE FROM events WHERE actor LIKE 'ai:%' AND substr(at, 1, 10) < ?").run(cutoff);
  const log = db.prepare("DELETE FROM task_log WHERE actor LIKE 'ai:%' AND substr(created_at, 1, 10) < ?").run(cutoff);
  return Number(ev.changes) + Number(log.changes);
}

export function eraseAll(db: DatabaseSync): void {
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const t of [...TABLES].reverse()) if (t !== 'settings' && t !== 'agent_clients') db.exec(`DELETE FROM ${t}`);
    db.exec('DELETE FROM notices_sent');
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function startMaintenance(db: DatabaseSync, clock: Clock, jobs: MaintenanceJob[]): () => void {
  const lastRun = new Map<number, string>();
  const run = () => {
    const s = getSettings(db);
    const today = clock.today(s.time_zone);
    jobs.forEach((job, i) => {
      if (lastRun.get(i) === today) return;
      lastRun.set(i, today);
      try {
        job(db, today, s);
      } catch (err) {
        console.error(`gameplan maintenance job failed: ${(err as Error).message}`);
      }
    });
  };
  run();
  const t = setInterval(run, HOUR_MS);
  t.unref?.();
  return () => clearInterval(t);
}
