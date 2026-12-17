import { describe, expect, it } from 'vitest';
import { fixedClock } from '../src/clock.js';
import { onboardingBoot } from '../src/demo/boot.js';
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
    expect(first).not.toHaveProperty('getStarted');
    expect((await a.call('PATCH', '/api/settings', { onboarded_at: '2026-12-09T09:00:00.000Z' })).status).toBe(200);
    const after = (await a.call('GET', '/api/onboarding')).body;
    expect(after.showIntro).toBe(false);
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
