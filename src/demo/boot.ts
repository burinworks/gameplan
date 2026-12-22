import type { DatabaseSync } from 'node:sqlite';
import { isValidTimeZone, type Clock } from '../clock.js';
import { getSettings, type Settings } from '../domain/settings.js';
import { createDemo, demoProject } from './demo.js';

export type OnboardingBoot = 'intro' | 'quiet' | 'done';

const put = (db: DatabaseSync, key: string, value: unknown): void =>
  void db.prepare('INSERT INTO settings(key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json').run(key, JSON.stringify(value));

function seedTimeZone(db: DatabaseSync): void {
  if (db.prepare("SELECT 1 FROM settings WHERE key = 'time_zone'").get()) return;
  const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (isValidTimeZone(zone)) put(db, 'time_zone', zone);
}

export function onboardingBoot(db: DatabaseSync, clock: Clock, env: Record<string, string | undefined> = process.env): OnboardingBoot {
  if (getSettings(db).onboarded_at !== null) return 'done';
  const count = (where: string): number => Number((db.prepare(`SELECT count(*) AS n FROM projects ${where}`).get() as { n: number }).n);
  if (count('WHERE is_demo = 0') > 0) {
    put(db, 'onboarded_at', clock.now());
    return 'quiet';
  }
  if (count('') === 0 && env.GAMEPLAN_DEMO !== '0') {
    seedTimeZone(db);
    createDemo(db, clock);
  }
  return 'intro';
}

export function onboardingInfo(db: DatabaseSync, settings: Settings) {
  const demo = demoProject(db);
  return { showIntro: settings.onboarded_at === null, demoExists: demo !== null, demoSlug: demo?.slug ?? null };
}
