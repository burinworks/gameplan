import { describe, expect, it } from 'vitest';
import { createDemo, demoProject, removeDemo } from '../src/demo/demo.js';
import { buildDemo } from '../src/demo/podcast.js';
import { home, projectTree, updates } from '../src/domain/queries.js';
import { getSettings } from '../src/domain/settings.js';
import { expectCode, setup, YOU } from './helpers.js';

const NOW = '2026-12-09T09:00:00Z';
const TODAY = '2026-12-09';
const AI = { actor: 'ai:Claude' };

function demoWorld() {
  const s = setup(NOW);
  s.db.prepare("INSERT INTO settings(key, value_json) VALUES ('time_zone', '\"UTC\"')").run();
  const made = createDemo(s.db, s.clock);
  return { ...s, ...made, tree: () => projectTree(s.db, made.slug, TODAY) };
}

const rows = (db: ReturnType<typeof setup>['db'], sql: string, ...args: string[]) => db.prepare(sql).all(...args) as Record<string, unknown>[];

describe('demo project', () => {
  it('builds the podcast', () => {
    const w = demoWorld();
    const tree = w.tree();
    expect(tree.project.name).toBe('Launch a podcast');
    expect(tree.project.demo).toBe(true);
    expect(w.slug).toBe('launch-a-podcast');
    expect(tree.milestones.map((m) => [m.name, m.status, m.start, m.due])).toEqual([
      ['Plan', 'done', '2026-11-18', '2026-12-01'],
      ['Record the pilot', 'active', '2026-12-02', '2026-12-19'],
      ['Launch', 'planned', '2026-12-20', '2027-01-08'],
    ]);
    expect(tree.project.areas.map((a) => a.name)).toEqual(['Content', 'Gear', 'Promo']);
    expect(new Set(tree.project.areas.map((a) => a.color)).size).toBe(3);
    const tasks = tree.milestones.flatMap((m) => m.tasks);
    expect(tasks).toHaveLength(12);
    expect(tasks.filter((t) => t.status === 'done')).toHaveLength(3);
    expect(tasks.filter((t) => t.status === 'doing')).toHaveLength(1);
    expect(tasks.filter((t) => t.health === 'late')).toHaveLength(1);
    expect(tasks.filter((t) => t.priority === 'p1')).toHaveLength(1);
    const review = tasks.filter((t) => t.status === 'review');
    expect(review.map((t) => t.title)).toEqual(['Write show notes']);
    const ev = rows(w.db, "SELECT actor, reason FROM events WHERE entity_id = ? AND kind = 'status_changed' ORDER BY rowid DESC LIMIT 1", review[0]!.id)[0]!;
    expect(ev.actor).toBe('ai:Claude');
    expect(String(ev.reason).length).toBeGreaterThan(0);
    expect(home(w.db, TODAY, getSettings(w.db)).needsReview.map((r) => [r.task.title, r.by])).toEqual([['Write show notes', 'ai:Claude']]);
  });

  it('wires the details', () => {
    const w = demoWorld();
    const tasks = w.tree().milestones.flatMap((m) => m.tasks);
    const deps = (title: string) => tasks.find((t) => t.title === title)!.dependsOn.map((d) => d.title).sort();
    expect(deps('Record the pilot')).toEqual(['Book a guest', 'Buy a mic']);
    expect(deps('Edit the pilot')).toEqual(['Record the pilot']);
    expect(deps('Publish episode 1')).toEqual(['Edit the pilot']);
    expect(tasks.filter((t) => t.health === 'conflict')).toEqual([]);
    const edit = tasks.find((t) => t.title === 'Edit the pilot')!;
    expect(edit.todos).toHaveLength(4);
    expect(edit.todos.filter((d) => d.done)).toHaveLength(2);
    const logged = tasks.filter((t) => t.log.length > 0);
    expect(logged).toHaveLength(2);
    expect(logged.every((t) => t.status === 'done')).toBe(true);
    expect(rows(w.db, 'SELECT * FROM day_plan_items WHERE date = ?', TODAY)).toHaveLength(2);
    expect(home(w.db, TODAY, getSettings(w.db)).plan).toHaveLength(2);
    expect(rows(w.db, 'SELECT text, is_demo FROM inbox_items ORDER BY created_at').map((r) => [r.text, r.is_demo])).toEqual([
      ['Ask Dana about intro music', 1],
      ['Podcast cover — try 3 colours', 1],
    ]);
  });

  it('writes as demo', () => {
    const w = demoWorld();
    const actors = [
      ...rows(w.db, "SELECT actor FROM events WHERE json_extract(after_json, '$.status') IS NOT 'review'"),
      ...rows(w.db, 'SELECT actor FROM task_log'),
      ...rows(w.db, 'SELECT actor FROM inbox_items'),
    ].map((r) => r.actor);
    expect(actors.every((a) => a === 'demo')).toBe(true);
    expect(rows(w.db, "SELECT 1 FROM events WHERE actor = 'you'")).toEqual([]);
    expect(rows(w.db, 'SELECT 1 FROM events')).toHaveLength(1);
  });

  it('dates follow the day it is created', () => {
    const a = buildDemo('2026-12-09');
    const b = buildDemo('2027-03-01');
    expect(a.milestones[1]!.due).toBe('2026-12-19');
    expect(b.milestones[1]!.due).toBe('2027-03-11');
  });

  it('remove leaves nothing', () => {
    const s = setup(NOW);
    s.store.createProject(YOU, { name: 'Mine', firstMilestone: { name: 'M1', start: '2026-11-01', due: '2027-06-30' } });
    s.store.capture(YOU, 'my own note');
    const before = Object.fromEntries(
      ['projects', 'areas', 'milestones', 'tasks', 'todos', 'dependencies', 'attachments', 'task_log', 'day_plan_items', 'events', 'inbox_items'].map((t) => [
        t,
        (s.db.prepare(`SELECT count(*) AS n FROM ${t}`).get() as { n: number }).n,
      ]),
    );
    createDemo(s.db, s.clock);
    expect(demoProject(s.db)).not.toBeNull();
    expect(removeDemo(s.db)).toBe(true);
    for (const [t, n] of Object.entries(before)) expect([t, (s.db.prepare(`SELECT count(*) AS n FROM ${t}`).get() as { n: number }).n]).toEqual([t, n]);
    expect(demoProject(s.db)).toBeNull();
    expect(removeDemo(s.db)).toBe(false);
    expect(s.store.project('mine').name).toBe('Mine');
  });

  it('store guards', () => {
    const s = setup(NOW);
    const seen: string[] = [];
    s.store.onChange((e) => seen.push(e.kind));
    expectCode(() => s.store.removeDemo(YOU), 'not_found');
    expectCode(() => s.store.addDemo(AI), 'forbidden');
    expect(s.store.addDemo(YOU).demo).toBe(true);
    expectCode(() => s.store.addDemo(YOU), 'conflict');
    expectCode(() => s.store.removeDemo(AI), 'forbidden');
    s.store.removeDemo(YOU);
    expect(seen).toEqual(['demo_added', 'demo_removed']);
    expect(rows(s.db, 'SELECT 1 FROM events')).toEqual([]);
  });

  it('seeded changes stay out of updates; later agent work shows', () => {
    const w = demoWorld();
    expect(updates(w.db)).toEqual([]);
    const ms = w.tree().milestones[1]!.id;
    w.store.createTask(AI, ms, { title: 'Write show notes' });
    expect(updates(w.db, { actor: 'agents' }).map((u) => u.label)).toContain('Write show notes');
  });
});
