import type { DatabaseSync } from 'node:sqlite';
import type { Clock } from '../clock.js';
import { eraseProjectRows } from '../domain/erase.js';
import { getSettings } from '../domain/settings.js';
import { newId, slugify } from '../ids.js';
import { buildDemo, DEMO_AGENT } from './podcast.js';

export const DEMO_ACTOR = 'demo';
export const DEMO_BATCH = 'demo';

export function uniqueSlug(db: DatabaseSync, base: string): string {
  const taken = db.prepare('SELECT 1 FROM projects WHERE slug = ?');
  let slug = base;
  for (let i = 2; taken.get(slug); i++) slug = `${base}-${i}`;
  return slug;
}

export function demoProject(db: DatabaseSync): { id: string; slug: string } | null {
  return (db.prepare('SELECT id, slug FROM projects WHERE is_demo = 1 ORDER BY rowid LIMIT 1').get() as { id: string; slug: string } | undefined) ?? null;
}

const daysBefore = (now: string, days: number): string => new Date(Date.parse(now) - days * 86_400_000).toISOString();

export function createDemo(db: DatabaseSync, clock: Clock): { projectId: string; slug: string } {
  const now = clock.now();
  const today = clock.today(getSettings(db).time_zone);
  const demo = buildDemo(today);
  const run = (sql: string, ...args: (string | number | null)[]): void => void db.prepare(sql).run(...args);
  const nested = db.isTransaction;
  if (!nested) db.exec('BEGIN IMMEDIATE');
  try {
    const projectId = newId('prj');
    const slug = uniqueSlug(db, slugify(demo.name));
    const ord = Number((db.prepare('SELECT COALESCE(MAX(ord), -1) + 1 AS n FROM projects').get() as { n: number }).n);
    run('INSERT INTO projects(id, slug, name, color, status, ord, created_at, is_demo) VALUES (?,?,?,?,?,?,?,1)', projectId, slug, demo.name, demo.color, 'active', ord, now);
    const areaIds = new Map<string, string>();
    demo.areas.forEach((a, i) => {
      const id = newId('ar');
      areaIds.set(a.name, id);
      run('INSERT INTO areas(id, project_id, name, color, ord) VALUES (?,?,?,?,?)', id, projectId, a.name, a.color, i);
    });
    const taskIds = new Map<string, string>();
    demo.milestones.forEach((m, mi) => {
      const milestoneId = newId('ms');
      run('INSERT INTO milestones(id, project_id, name, "start", due, status, color, ord, created_at) VALUES (?,?,?,?,?,?,?,?,?)', milestoneId, projectId, m.name, m.start, m.due, m.status, m.color, mi, now);
      m.tasks.forEach((t, ti) => {
        const id = newId('tk');
        taskIds.set(t.key, id);
        run(
          'INSERT INTO tasks(id, milestone_id, area_id, title, "start", "end", status, priority, executor, ord, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
          id,
          milestoneId,
          areaIds.get(t.area) ?? null,
          t.title,
          t.start,
          t.end,
          t.status,
          t.priority,
          t.review ? 'ai' : 'manual',
          ti,
          now,
          now,
        );
        t.todos.forEach((d, di) =>
          run('INSERT INTO todos(id, task_id, title, done, done_at, ord) VALUES (?,?,?,?,?,?)', newId('td'), id, d.title, d.done ? 1 : 0, d.done ? now : null, di),
        );
        if (t.log) run('INSERT INTO task_log(id, task_id, text, actor, created_at) VALUES (?,?,?,?,?)', newId('lg'), id, t.log.text, DEMO_ACTOR, daysBefore(now, t.log.daysAgo));
        if (t.review)
          run(
            'INSERT INTO events(id, project_id, entity, entity_id, label, actor, kind, before_json, after_json, reason, batch_id, at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
            newId('ev'),
            projectId,
            'task',
            id,
            t.title,
            DEMO_AGENT,
            'status_changed',
            JSON.stringify({ status: 'doing' }),
            JSON.stringify({ status: 'review' }),
            t.review.reason,
            DEMO_BATCH,
            now,
          );
      });
    });
    for (const m of demo.milestones)
      for (const t of m.tasks)
        for (const key of t.after)
          run('INSERT INTO dependencies(id, from_task_id, to_task_id, to_milestone_id, created_at) VALUES (?,?,?,NULL,?)', newId('dep'), taskIds.get(t.key)!, taskIds.get(key)!, now);
    const nextOrd = Number((db.prepare('SELECT COALESCE(MAX(ord), -1) + 1 AS n FROM day_plan_items WHERE date = ?').get(today) as { n: number }).n);
    demo.today.forEach((key, i) => run('INSERT INTO day_plan_items(date, task_id, ord) VALUES (?,?,?)', today, taskIds.get(key)!, nextOrd + i));
    demo.inbox.forEach((text, i) =>
      run('INSERT INTO inbox_items(id, text, actor, created_at, is_demo) VALUES (?,?,?,?,1)', newId('inb'), text, DEMO_ACTOR, daysBefore(now, (demo.inbox.length - i) / 24)),
    );
    if (!nested) db.exec('COMMIT');
    return { projectId, slug };
  } catch (err) {
    if (!nested) db.exec('ROLLBACK');
    throw err;
  }
}

export function removeDemo(db: DatabaseSync): boolean {
  const ids = (db.prepare('SELECT id FROM projects WHERE is_demo = 1').all() as { id: string }[]).map((r) => r.id);
  const nested = db.isTransaction;
  if (!nested) db.exec('BEGIN IMMEDIATE');
  try {
    for (const id of ids) eraseProjectRows(db, id);
    const inbox = Number(db.prepare('DELETE FROM inbox_items WHERE is_demo = 1').run().changes);
    if (!nested) db.exec('COMMIT');
    return ids.length > 0 || inbox > 0;
  } catch (err) {
    if (!nested) db.exec('ROLLBACK');
    throw err;
  }
}
