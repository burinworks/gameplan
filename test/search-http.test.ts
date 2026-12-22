import { describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.js';
import { setup, YOU } from './helpers.js';

function world() {
  const s = setup();
  const { store, db } = s;
  store.createProject(YOU, { name: 'mcp-pipe', firstMilestone: { name: 'M4 · Launch', start: '2026-11-01', due: '2027-06-30' } });
  const ms = (db.prepare('SELECT id FROM milestones').get() as { id: string }).id;
  const t = store.createTask(YOU, ms, { title: 'README', todos: [{ title: 'Proofread intro' }] });
  store.attach(YOU, t.id, { role: 'context', url: '~/repos/mcp-pipe/README.md' });
  store.createProject(YOU, { name: 'Ready set', firstMilestone: { name: 'x', start: '2026-11-01', due: '2027-06-30' } });
  store.configureProject(YOU, 'ready-set', { status: 'dropped' });
  const app = createApp({ store, db, clock: s.clock });
  const raw = (path: string) => app.request(path);
  const get = async (path: string) => (await raw(path)).json() as Promise<any>;
  return { ...s, ms, t, raw, get };
}

describe('search over HTTP', () => {
  it('old /api/search call returns the same items in the same order', async () => {
    const { get } = world();
    expect((await get('/api/search?q=read')).map((h: { type: string; title: string }) => [h.type, h.title])).toEqual([
      ['task', 'README'],
      ['todo', 'Proofread intro'],
      ['attachment', 'README.md'],
      ['project', 'Ready set'],
    ]);
  });

  it('per_type=3 caps each type', async () => {
    const { store, ms, get } = world();
    for (let i = 0; i < 5; i++) store.createTask(YOU, ms, { title: `Tango ${i}` });
    store.capture(YOU, 'Tango note');
    const hits = await get('/api/search?q=tango&per_type=3');
    expect(hits.filter((h: { type: string }) => h.type === 'task')).toHaveLength(3);
    expect(hits.filter((h: { type: string }) => h.type === 'inbox')).toHaveLength(1);
  });

  it('type=task returns only tasks', async () => {
    const { get } = world();
    expect((await get('/api/search?q=read&type=task')).map((h: { type: string }) => h.type)).toEqual(['task']);
  });

  it('to-do and attachment hits carry taskId', async () => {
    const { t, get } = world();
    const hits = await get('/api/search?q=read');
    expect(hits.find((h: { type: string }) => h.type === 'todo').taskId).toBe(t.id);
    expect(hits.find((h: { type: string }) => h.type === 'attachment').taskId).toBe(t.id);
  });

  it('/api/search/results parses every param', async () => {
    const { get } = world();
    const r = await get('/api/search/results?q=release&type=task&in=mcp-pipe&status=open,review&prio=p1&by=ai&when=week&sort=due&group=1&archived=1&limit=10&offset=0');
    expect(r).toMatchObject({ total: expect.any(Number), counts: expect.any(Object), archivedCount: expect.any(Number), hits: expect.any(Array) });
    const all = await get('/api/search/results?q=read');
    expect(all.total).toBe(4);
    expect(all.counts.all).toBe(4);
  });

  it.each([
    ['type=bogus', 'type'],
    ['status=later', 'status'],
    ['prio=p9', 'prio'],
    ['by=robot', 'by'],
    ['sort=size', 'sort'],
    ['when=2026-13-01..2026-12-01', 'when'],
    ['when=2026-12-05..2026-12-01', 'when'],
    ['limit=500', 'limit'],
    ['offset=-1', 'offset'],
  ])('%s → 400 naming %s', async (qs, name) => {
    const { raw } = world();
    const res = await raw(`/api/search/results?q=x&${qs}`);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { message: string } }).error.message).toContain(name);
  });

  it('unknown project slug → 200 with 0 results', async () => {
    const { raw } = world();
    const res = await raw('/api/search/results?q=read&in=gone');
    expect(res.status).toBe(200);
    expect(((await res.json()) as { total: number }).total).toBe(0);
  });
});
