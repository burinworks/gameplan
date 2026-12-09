import type { DatabaseSync } from 'node:sqlite';
import { addDays, type Clock } from './clock.js';
import { getSettings, type Settings } from './domain/settings.js';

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
