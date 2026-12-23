import { describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.js';
import { setup, YOU } from './helpers.js';

function world() {
  const s = setup('2026-11-29T09:00:00Z');
  s.store.createProject(YOU, { name: 'X', slug: 'x', firstMilestone: { name: 'Design', start: '2026-11-01', due: '2026-12-20' } });
  const design = (s.db.prepare('SELECT id FROM milestones').get() as { id: string }).id;
  const build = s.store.createMilestone(YOU, 'x', { name: 'Build', start: '2026-12-21', due: '2027-01-20' }).id;
  const a = s.store.createTask(YOU, design, { title: 'A', start: '2026-11-30', end: '2026-12-02' });
  const b = s.store.createTask(YOU, build, { title: 'B', start: '2026-12-22', end: '2026-12-24', after: [a.id] });
  const app = createApp({ store: s.store, db: s.db, clock: s.clock });
  const http = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as any };
  };
  const names = async () => (await http('GET', '/api/projects/x')).body.milestones.map((m: { name: string }) => m.name);
  const depsOfB = async () => (await http('GET', `/api/tasks/${b.id}`)).body.dependsOn.length;
  return { ...s, design, a, b, http, names, depsOfB };
}

const LIST = '/api/projects/x/archived-milestones';

describe('archived milestones of a project', () => {
  it('lists only the archived ones', async () => {
    const w = world();
    expect((await w.http('GET', LIST)).body).toEqual([]);
    await w.http('POST', '/api/archive', { entity: 'milestone', id: w.design });
    const { status, body } = await w.http('GET', LIST);
    expect(status).toBe(200);
    expect(body).toEqual([{ id: w.design, name: 'Design', color: expect.anything() }]);
    expect(await w.names()).toEqual(['Build']);
  });

  it('unarchiving brings back the milestone, its tasks and the links to them', async () => {
    const w = world();
    expect(await w.depsOfB()).toBe(1);
    await w.http('POST', '/api/archive', { entity: 'milestone', id: w.design });
    expect(await w.depsOfB()).toBe(0);
    await w.http('POST', '/api/restore', { entity: 'milestone', id: w.design });
    expect((await w.http('GET', LIST)).body).toEqual([]);
    expect(await w.names()).toEqual(['Design', 'Build']);
    expect((await w.http('GET', `/api/tasks/${w.a.id}`)).status).toBe(200);
    expect(await w.depsOfB()).toBe(1);
  });

  it('is not found for an unknown project', async () => {
    expect((await world().http('GET', '/api/projects/nope/archived-milestones')).status).toBe(404);
  });
});
