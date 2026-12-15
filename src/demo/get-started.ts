import type { DatabaseSync } from 'node:sqlite';
import { diffDays } from '../clock.js';
import type { Settings } from '../domain/settings.js';
import { demoProject } from './demo.js';

export const GET_STARTED_IDS = ['project', 'inbox', 'today', 'agent', 'demo'] as const;
export type GetStartedId = (typeof GET_STARTED_IDS)[number];
export const GET_STARTED_DAYS = 14;

export interface GetStarted {
  visible: boolean;
  items: { id: GetStartedId; done: boolean }[];
}

function localDay(instant: string, tz: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(instant));
}

export function getStarted(db: DatabaseSync, settings: Pick<Settings, 'onboarded_at' | 'get_started_dismissed_at' | 'time_zone'>, today: string): GetStarted {
  const has = (sql: string, ...args: string[]): boolean => db.prepare(sql).get(...args) !== undefined;
  const done: Record<GetStartedId, boolean> = {
    project: has('SELECT 1 FROM projects WHERE is_demo = 0 LIMIT 1'),
    inbox: has('SELECT 1 FROM inbox_items WHERE is_demo = 0 LIMIT 1'),
    today: has(
      `SELECT 1 FROM day_plan_items d JOIN tasks t ON t.id = d.task_id JOIN milestones m ON m.id = t.milestone_id JOIN projects p ON p.id = m.project_id
       WHERE d.date = ? AND p.is_demo = 0 LIMIT 1`,
      today,
    ),
    agent: has('SELECT 1 FROM agent_clients LIMIT 1'),
    demo: demoProject(db) === null,
  };
  const items = GET_STARTED_IDS.map((id) => ({ id, done: done[id] }));
  const fresh = settings.onboarded_at !== null && diffDays(localDay(settings.onboarded_at, settings.time_zone), today) <= GET_STARTED_DAYS;
  return { visible: fresh && settings.get_started_dismissed_at === null && items.some((i) => !i.done), items };
}

export function onboardingInfo(db: DatabaseSync, settings: Settings, today: string) {
  const demo = demoProject(db);
  return { showIntro: settings.onboarded_at === null, demoExists: demo !== null, demoSlug: demo?.slug ?? null, getStarted: getStarted(db, settings, today) };
}
