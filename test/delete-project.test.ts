import { describe, expect, it } from 'vitest';
import { revert } from '../src/domain/revert.js';
import { createApp } from '../src/server/app.js';
import { expectCode, setup, YOU } from './helpers.js';

function world() {
  const s = setup('2026-11-29T09:00:00Z');
  s.store.createProject(YOU, { name: 'Alpha', slug: 'alpha', areas: [{ name: 'Core' }], firstMilestone: { name: 'A1', start: '2026-11-01', due: '2026-12-20' } });
  s.store.createProject(YOU, { name: 'Beta', slug: 'beta', firstMilestone: { name: 'B1', start: '2026-11-01', due: '2026-12-20' } });
  const msOf = (slug: string) => (s.db.prepare('SELECT m.id FROM milestones m JOIN projects p ON p.id = m.project_id WHERE p.slug = ?').get(slug) as { id: string }).id;
  const a = s.store.createTask(YOU, msOf('alpha'), { title: 'A task', area: 'Core', start: '2026-11-30', end: '2026-12-02', todos: [{ title: 'x' }] });
  const b = s.store.createTask(YOU, msOf('beta'), { title: 'B task', start: '2026-12-03', end: '2026-12-04' });
  const b2 = s.store.createTask(YOU, msOf('beta'), { title: 'B waits for milestone', start: '2026-12-21', end: '2026-12-22' });
  s.store.addDependency(YOU, b.id, { taskId: a.id });
  s.store.addDependency(YOU, b2.id, { milestoneId: msOf('alpha') });
  s.store.addLogEntry(YOU, a.id, 'note');
  s.store.attach(YOU, a.id, { role: 'deliverable', url: 'https://github.com/o/r/pull/3' });
  s.store.planDay(YOU, '2026-11-29', [{ taskId: a.id }, { taskId: b.id }]);
  const app = createApp({ store: s.store, db: s.db, clock: s.clock });
  const http = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as any };
  };
  return { ...s, a, b, b2, http };
}

describe('delete project', () => {
  it('needs the exact name', async () => {
    const w = world();
    for (const confirm of [undefined, '', 'alpha', 'Alpha ']) {
      const r = await w.http('DELETE', '/api/projects/alpha', confirm === undefined ? {} : { confirm });
      expect(r.status).toBe(400);
      expect(r.body.error.message).toBe('Type the project name to confirm');
    }
    expect(w.store.project('alpha').name).toBe('Alpha');
  });

  it('agents are forbidden', () => {
    const w = world();
    expectCode(() => w.store.deleteProject({ actor: 'ai:codex' }, 'alpha', 'Alpha'), 'forbidden');
  });

  it('removes everything under it, including other projects\' dependencies on it', async () => {
    const w = world();
    const r = await w.http('DELETE', '/api/projects/alpha', { confirm: 'Alpha' });
    expect(r.status).toBe(200);
    for (const [table, where] of [
      ['projects', "slug = 'alpha'"],
      ['areas', "name = 'Core'"],
      ['milestones', "name = 'A1'"],
      ['tasks', "title = 'A task'"],
      ['todos', "title = 'x'"],
      ['task_log', "text = 'note'"],
      ['attachments', "url LIKE '%pull/3'"],
      ['dependencies', '1 = 1'],
      ['day_plan_items', `task_id = '${w.a.id}'`],
    ] as const)
      expect(w.db.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${where}`).get(), table).toEqual({ n: 0 });
    expect(w.db.prepare("SELECT count(*) AS n FROM events WHERE project_id IS NOT NULL AND label IN ('Alpha','A1','A task')").get()).toEqual({ n: 0 });
    const tree = await w.http('GET', '/api/projects/beta');
    expect(tree.status).toBe(200);
    expect(tree.body.milestones[0].tasks.map((t: { dependsOn: unknown[] }) => t.dependsOn.length)).toEqual([0, 0]);
    expect((await w.http('GET', '/api/home')).status).toBe(200);
    expect((await w.http('GET', '/api/timeline')).status).toBe(200);
    expect((await w.http('GET', '/api/updates')).status).toBe(200);
    expect(w.db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(w.store.dayPlan('2026-11-29').map((x) => x.taskId)).toEqual([w.b.id]);
  });

  it('leaves one project_deleted event that cannot be reverted', async () => {
    const w = world();
    await w.http('DELETE', '/api/projects/alpha', { confirm: 'Alpha' });
    const evs = w.db.prepare("SELECT id, project_id, label, before_json, after_json FROM events WHERE kind = 'project_deleted'").all() as Record<string, unknown>[];
    expect(evs).toEqual([expect.objectContaining({ project_id: null, label: 'Alpha', before_json: null, after_json: null })]);
    expectCode(() => revert(w.store, YOU, evs[0]!.id as string), 'invalid');
  });

  it('reverting a day plan that mentioned a deleted project is a clean conflict', async () => {
    const w = world();
    w.store.planDay(YOU, '2026-11-29', [{ taskId: w.b.id }]);
    const ev = w.db.prepare("SELECT id FROM events WHERE kind = 'day_planned' ORDER BY rowid DESC LIMIT 1").get() as { id: string };
    await w.http('DELETE', '/api/projects/alpha', { confirm: 'Alpha' });
    expectCode(() => revert(w.store, YOU, ev.id), 'conflict');
    const res = await w.http('POST', `/api/events/${ev.id}/revert`);
    expect(res.status).toBe(409);
    expect(w.store.dayPlan('2026-11-29').map((x) => x.taskId)).toEqual([w.b.id]);
  });

  it('works for an archived project', async () => {
    const w = world();
    w.store.archive(YOU, 'project', w.store.project('alpha').id);
    expect((await w.http('DELETE', '/api/projects/alpha', { confirm: 'Alpha' })).status).toBe(200);
    expect((await w.http('GET', '/api/projects/alpha?archived=1')).status).toBe(404);
  });
});
