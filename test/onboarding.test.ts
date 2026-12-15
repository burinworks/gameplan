import { describe, expect, it } from 'vitest';
import { fixedClock } from '../src/clock.js';
import { onboardingBoot } from '../src/demo/boot.js';
import { getStarted } from '../src/demo/get-started.js';
import { getSettings } from '../src/domain/settings.js';
import { createApp } from '../src/server/app.js';
import { setup, YOU } from './helpers.js';

const NOW = '2026-12-09T09:00:00Z';
const projects = (db: ReturnType<typeof setup>['db']) => db.prepare('SELECT slug, is_demo FROM projects').all() as { slug: string; is_demo: number }[];

function api(s = setup(NOW)) {
  const app = createApp({ store: s.store, db: s.db, clock: s.clock });
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const ct = res.headers.get('content-type') ?? '';
    return { status: res.status, body: (ct.includes('json') ? await res.json() : await res.text()) as any };
  };
  return { ...s, call };
}

describe('onboarding boot', () => {
  it('fresh db → demo + intro', () => {
    const s = setup(NOW);
    expect(onboardingBoot(s.db, s.clock, {})).toBe('intro');
    expect(projects(s.db)).toEqual([{ slug: 'launch-a-podcast', is_demo: 1 }]);
    expect(getSettings(s.db).onboarded_at).toBeNull();
  });

  it('quit mid-intro → still intro, one demo', () => {
    const s = setup(NOW);
    onboardingBoot(s.db, s.clock, {});
    expect(onboardingBoot(s.db, s.clock, {})).toBe('intro');
    expect(projects(s.db)).toHaveLength(1);
    expect(getSettings(s.db).onboarded_at).toBeNull();
  });

  it('existing db → quiet', () => {
    const s = setup(NOW);
    s.store.createProject(YOU, { name: 'Mine' });
    expect(onboardingBoot(s.db, s.clock, {})).toBe('quiet');
    expect(getSettings(s.db).onboarded_at).toBe('2026-12-09T09:00:00.000Z');
    expect(projects(s.db)).toEqual([{ slug: 'mine', is_demo: 0 }]);
    expect(getStarted(s.db, getSettings(s.db), '2026-12-09').visible).toBe(false);
  });

  it('onboarded → done', () => {
    const s = setup(NOW);
    s.store.setSettings(YOU, { onboarded_at: '2026-12-01T10:00:00.000Z' });
    expect(onboardingBoot(s.db, s.clock, {})).toBe('done');
    expect(projects(s.db)).toEqual([]);
    expect(getSettings(s.db).onboarded_at).toBe('2026-12-01T10:00:00.000Z');
  });

  it('GAMEPLAN_DEMO=0 → no demo', () => {
    const s = setup(NOW);
    expect(onboardingBoot(s.db, s.clock, { GAMEPLAN_DEMO: '0' })).toBe('intro');
    expect(projects(s.db)).toEqual([]);
  });

  it('demo deleted before the intro ended → intro, no second demo', () => {
    const s = setup(NOW);
    onboardingBoot(s.db, s.clock, {});
    s.store.removeDemo(YOU);
    s.store.createProject(YOU, { name: 'Mine' });
    expect(onboardingBoot(s.db, s.clock, {})).toBe('quiet');
    expect(projects(s.db)).toEqual([{ slug: 'mine', is_demo: 0 }]);
  });
});

describe('onboarding api', () => {
  it('GET /api/onboarding', async () => {
    const a = api();
    onboardingBoot(a.db, a.clock, {});
    const first = (await a.call('GET', '/api/onboarding')).body;
    expect(first).toMatchObject({ showIntro: true, demoExists: true, demoSlug: 'launch-a-podcast' });
    expect(first.getStarted.visible).toBe(false);
    expect((await a.call('PATCH', '/api/settings', { onboarded_at: '2026-12-09T09:00:00.000Z' })).status).toBe(200);
    const after = (await a.call('GET', '/api/onboarding')).body;
    expect(after.showIntro).toBe(false);
    expect(after.getStarted.visible).toBe(true);
  });

  it('get started ticks', async () => {
    const a = api();
    onboardingBoot(a.db, a.clock, {});
    const ticks = async () => Object.fromEntries(((await a.call('GET', '/api/onboarding')).body.getStarted.items as { id: string; done: boolean }[]).map((i) => [i.id, i.done]));
    expect(await ticks()).toEqual({ project: false, inbox: false, today: false, agent: false, demo: false });
    await a.call('POST', '/api/projects', { name: 'Mine', firstMilestone: { name: 'M1' } });
    expect((await ticks()).project).toBe(true);
    await a.call('POST', '/api/inbox', { text: 'note' });
    expect((await ticks()).inbox).toBe(true);
    const ms = (await a.call('GET', '/api/projects/mine')).body.milestones[0].id as string;
    const task = (await a.call('POST', `/api/milestones/${ms}/tasks`, { title: 'T' })).body.id as string;
    const today = a.store.today();
    expect((await a.call('PUT', `/api/day-plan/${today}`, { items: [{ taskId: task }] })).status).toBe(200);
    expect((await ticks()).today).toBe(true);
    a.db.prepare("INSERT INTO agent_clients(name, first_seen, last_seen, calls) VALUES ('Claude Code', '2026-12-09', '2026-12-09', 1)").run();
    expect((await ticks()).agent).toBe(true);
    expect((await a.call('DELETE', '/api/demo')).status).toBe(204);
    expect(await ticks()).toEqual({ project: true, inbox: true, today: true, agent: true, demo: true });
  });

  it('get started hides', () => {
    const s = setup(NOW);
    s.store.setSettings(YOU, { time_zone: 'UTC' });
    onboardingBoot(s.db, s.clock, {});
    const at = (today: string) => getStarted(s.db, getSettings(s.db), today).visible;
    expect(at('2026-12-09')).toBe(false);
    s.store.setSettings(YOU, { onboarded_at: '2026-12-09T09:00:00.000Z' });
    expect(at('2026-12-09')).toBe(true);
    expect(at('2026-12-23')).toBe(true);
    expect(at('2026-12-24')).toBe(false);
    s.store.setSettings(YOU, { get_started_dismissed_at: '2026-12-10T09:00:00.000Z' });
    expect(at('2026-12-10')).toBe(false);
    s.store.setSettings(YOU, { get_started_dismissed_at: null });
    s.store.createProject(YOU, { name: 'Mine', firstMilestone: { name: 'M1' } });
    s.store.capture(YOU, 'note');
    const ms = (s.db.prepare("SELECT m.id FROM milestones m JOIN projects p ON p.id = m.project_id WHERE p.is_demo = 0").get() as { id: string }).id;
    const t = s.store.createTask(YOU, ms, { title: 'T' });
    s.store.planDay(YOU, '2026-12-10', [{ taskId: t.id }]);
    s.db.prepare("INSERT INTO agent_clients(name, first_seen, last_seen, calls) VALUES ('Codex', '2026-12-09', '2026-12-09', 1)").run();
    expect(at('2026-12-10')).toBe(true);
    s.store.removeDemo(YOU);
    expect(at('2026-12-10')).toBe(false);
  });

  it('POST /api/demo twice → 409; DELETE with none → 404', async () => {
    const a = api();
    expect((await a.call('DELETE', '/api/demo')).status).toBe(404);
    const made = await a.call('POST', '/api/demo');
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({ slug: 'launch-a-podcast', demo: true });
    expect((await a.call('POST', '/api/demo')).status).toBe(409);
    expect((await a.call('GET', '/api/projects')).body[0]).toMatchObject({ slug: 'launch-a-podcast', demo: true });
    expect((await a.call('GET', '/api/inbox')).body.items.every((i: { demo: boolean }) => i.demo)).toBe(true);
  });

  it('a fixed clock in another zone still lands the plan on today', () => {
    const s = setup(NOW);
    s.store.setSettings(YOU, { time_zone: 'Pacific/Auckland' });
    onboardingBoot(s.db, fixedClock('2026-12-09T20:00:00Z'), {});
    expect(s.db.prepare('SELECT DISTINCT date FROM day_plan_items').all()).toEqual([{ date: '2026-12-10' }]);
  });
});
