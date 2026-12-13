import type { DatabaseSync } from 'node:sqlite';
import { addDays, type Clock } from './clock.js';
import { getSettings, type Settings } from './domain/settings.js';
import { eraseProjectRows } from './domain/erase.js';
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
    for (const id of ids) eraseProjectRows(db, id);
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

export type JobRun = { kind: 'never' } | { kind: 'done'; day: string } | { kind: 'failed'; day: string; tries: number };

export const JOB_TRIES = 3;

export function jobDue(run: JobRun, today: string): boolean {
  if (run.kind === 'never' || run.day !== today) return true;
  return run.kind === 'failed' && run.tries < JOB_TRIES;
}

export function jobAfter(run: JobRun, today: string, ok: boolean): JobRun {
  if (ok) return { kind: 'done', day: today };
  return { kind: 'failed', day: today, tries: run.kind === 'failed' && run.day === today ? run.tries + 1 : 1 };
}

export function startMaintenance(db: DatabaseSync, clock: Clock, jobs: MaintenanceJob[]): () => void {
  const runs: JobRun[] = jobs.map(() => ({ kind: 'never' }));
  const run = () => {
    const s = getSettings(db);
    const today = clock.today(s.time_zone);
    jobs.forEach((job, i) => {
      if (!jobDue(runs[i]!, today)) return;
      let ok = true;
      try {
        job(db, today, s);
      } catch (err) {
        ok = false;
        console.error(`gameplan maintenance job failed: ${(err as Error).message}`);
      }
      runs[i] = jobAfter(runs[i]!, today, ok);
    });
  };
  run();
  const t = setInterval(run, HOUR_MS);
  t.unref?.();
  return () => clearInterval(t);
}
