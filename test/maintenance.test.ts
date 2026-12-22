import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Clock } from '../src/clock.js';
import { getSettings } from '../src/domain/settings.js';
import { purgeAgentActivity, purgeArchivedProjects, purgeInbox, startMaintenance } from '../src/maintenance.js';
import { YOU } from './helpers.js';
import { setup } from './helpers.js';

const TODAY = '2026-11-26';
const ago = (days: number) => new Date(Date.parse(`${TODAY}T09:00:00Z`) - days * 86_400_000).toISOString();

function seed(db: ReturnType<typeof setup>['db']) {
  const ins = db.prepare('INSERT INTO inbox_items (id, text, actor, created_at, triaged_at, archived_at) VALUES (?, ?, ?, ?, ?, ?)');
  ins.run('open-old', 'open', 'you', ago(40), null, null);
  ins.run('triaged-old', 'triaged', 'you', ago(45), ago(40), null);
  ins.run('archived-old', 'archived', 'you', ago(45), null, ago(31));
  ins.run('triaged-new', 'recent', 'you', ago(5), ago(3), null);
}

const ids = (db: ReturnType<typeof setup>['db']) =>
  (db.prepare('SELECT id FROM inbox_items ORDER BY id').all() as { id: string }[]).map((r) => r.id);

afterEach(() => vi.useRealTimers());

describe('maintenance', () => {
  it('purgeInbox removes handled items older than N days, keeps open ones', () => {
    const { db } = setup();
    seed(db);
    expect(purgeInbox(db, TODAY, 30)).toBe(2);
    expect(ids(db)).toEqual(['open-old', 'triaged-new']);
  });

  it('purgeInbox with 0 days is a no-op', () => {
    const { db } = setup();
    seed(db);
    expect(purgeInbox(db, TODAY, 0)).toBe(0);
    expect(ids(db)).toHaveLength(4);
  });

  it('startMaintenance runs each job once per day', () => {
    vi.useFakeTimers();
    const { db } = setup();
    let today = '2026-11-26';
    const clock: Clock = { now: () => `${today}T09:00:00Z`, today: () => today };
    const job = vi.fn();
    const stop = startMaintenance(db, clock, [job]);
    expect(job).toHaveBeenCalledTimes(1);
    expect(job).toHaveBeenCalledWith(db, '2026-11-26', getSettings(db));
    vi.advanceTimersByTime(3_600_000);
    expect(job).toHaveBeenCalledTimes(1);
    today = '2026-11-27';
    vi.advanceTimersByTime(3_600_000);
    expect(job).toHaveBeenCalledTimes(2);
    stop();
    today = '2026-11-28';
    vi.advanceTimersByTime(3_600_000);
    expect(job).toHaveBeenCalledTimes(2);
  });

  it('a failing job does not stop the others', () => {
    const { db } = setup();
    const ok = vi.fn();
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const stop = startMaintenance(db, { now: () => '', today: () => TODAY }, [() => { throw new Error('boom'); }, ok]);
    expect(ok).toHaveBeenCalledTimes(1);
    expect(err).toHaveBeenCalled();
    stop();
  });
});

describe('purges', () => {
  const count = (db: ReturnType<typeof setup>['db'], t: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;

  it('purgeArchivedProjects removes only projects archived longer than N days', () => {
    const { db, store } = setup();
    const mk = (name: string) => {
      const p = store.createProject(YOU, { name, areas: [{ name: 'A' }], firstMilestone: { name: 'M', start: '2026-11-01', due: '2027-06-30' } });
      const ms = (db.prepare('SELECT id FROM milestones WHERE project_id = ?').get(p.id) as { id: string }).id;
      const t = store.createTask(YOU, ms, { title: `${name} task`, todos: [{ title: 'x' }] });
      return { p, t };
    };
    const old = mk('Old');
    const recent = mk('Recent');
    mk('Live');
    store.createTask(YOU, (db.prepare("SELECT m.id FROM milestones m JOIN projects p ON p.id = m.project_id WHERE p.name = 'Live'").get() as { id: string }).id, { title: 'Depends' });
    db.prepare("UPDATE projects SET archived_at = ? WHERE id = ?").run(ago(100), old.p.id);
    db.prepare("UPDATE projects SET archived_at = ? WHERE id = ?").run(ago(10), recent.p.id);
    expect(purgeArchivedProjects(db, TODAY, 0)).toBe(0);
    expect(purgeArchivedProjects(db, TODAY, 90)).toBe(1);
    expect((db.prepare('SELECT name FROM projects ORDER BY name').all() as { name: string }[]).map((r) => r.name)).toEqual(['Live', 'Recent']);
    expect(db.prepare('SELECT 1 FROM tasks WHERE id = ?').get(old.t.id)).toBeUndefined();
    expect(db.prepare('SELECT 1 FROM todos WHERE task_id = ?').get(old.t.id)).toBeUndefined();
    expect(count(db, 'tasks')).toBe(3);
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  it('purgeAgentActivity keeps your own events', () => {
    const { db, store } = setup();
    store.createProject(YOU, { name: 'Mine' });
    store.createProject({ actor: 'ai:codex' }, { name: 'Theirs' });
    db.prepare('UPDATE events SET at = ?').run(ago(40));
    const before = count(db, 'events');
    expect(purgeAgentActivity(db, TODAY, 0)).toBe(0);
    const removed = purgeAgentActivity(db, TODAY, 30);
    expect(removed).toBeGreaterThan(0);
    expect(count(db, 'events')).toBe(before - removed);
    expect((db.prepare("SELECT COUNT(*) AS n FROM events WHERE actor LIKE 'ai:%'").get() as { n: number }).n).toBe(0);
    expect((db.prepare("SELECT COUNT(*) AS n FROM events WHERE actor = 'you'").get() as { n: number }).n).toBeGreaterThan(0);
    expect(purgeAgentActivity(db, TODAY, 90)).toBe(0);
  });
});

describe('maintenance job runs', () => {
  it('a job that failed is tried again the next hour, three times a day at most', async () => {
    const { jobAfter, jobDue, JOB_TRIES } = await import('../src/maintenance.js');
    let run = jobAfter({ kind: 'never' }, TODAY, false);
    expect(run).toEqual({ kind: 'failed', day: TODAY, tries: 1 });
    expect(jobDue(run, TODAY)).toBe(true);
    for (let i = 1; i < JOB_TRIES; i++) run = jobAfter(run, TODAY, false);
    expect(jobDue(run, TODAY)).toBe(false);
    expect(jobDue(run, '2026-11-27')).toBe(true);
    expect(jobDue(jobAfter(run, TODAY, true), TODAY)).toBe(false);
  });

  it('startMaintenance retries a failed job on the next tick and stops once it passes', () => {
    vi.useFakeTimers();
    const { db } = setup();
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let fail = true;
    const job = vi.fn(() => {
      if (fail) throw new Error('locked');
    });
    const stop = startMaintenance(db, { now: () => '', today: () => TODAY }, [job]);
    expect(job).toHaveBeenCalledTimes(1);
    fail = false;
    vi.advanceTimersByTime(3_600_000);
    expect(job).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(3_600_000);
    expect(job).toHaveBeenCalledTimes(2);
    stop();
    err.mockRestore();
  });
});
