import { describe, expect, it } from 'vitest';
import { getSettings, type Settings } from '../src/domain/settings.js';
import { dueNotices, markSent, reviewNotice, startNotices } from '../src/notify.js';
import { setup, YOU } from './helpers.js';

const at = (date: string, hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(Date.parse(`${date}T00:00:00Z`) + ((h! - 2) * 60 + m!) * 60_000).toISOString();
};

function seeded(over: Partial<Settings> = {}) {
  const s = setup('2026-12-01T09:00:00Z');
  s.store.createProject(YOU, { name: 'Site', areas: [{ name: 'Web' }], firstMilestone: { name: 'Beta', due: '2026-12-31' } });
  const msId = (s.db.prepare('SELECT id FROM milestones').get() as { id: string }).id;
  const task = (title: string, end: string) => s.store.createTask(YOU, msId, { title, start: end, end }).id;
  if (Object.keys(over).length) s.store.setSettings(YOU, over);
  const settings = () => getSettings(s.db);
  return { ...s, task, settings };
}

describe('notifications', () => {
  it('due reminders fire at notify_time on the end date, once', () => {
    const { db, task, settings } = seeded({ notify_due: 'day', notify_time: '09:00' });
    const id = task('Ship it', '2026-12-10');
    expect(dueNotices(db, at('2026-12-10', '08:59'), settings())).toEqual([]);
    const fired = dueNotices(db, at('2026-12-10', '09:00'), settings()).filter((n) => n.key.startsWith('due:'));
    expect(fired).toEqual([{ key: `due:${id}:2026-12-10`, title: 'Ship it', body: 'Due today', path: `/p/site/timeline?task=${id}` }]);
    markSent(db, fired[0]!.key, at('2026-12-10', '09:00'));
    expect(dueNotices(db, at('2026-12-10', '09:01'), settings()).filter((n) => n.key.startsWith('due:'))).toEqual([]);
  });

  it('day_before fires the day before; done tasks are skipped', () => {
    const { db, store, task, settings } = seeded({ notify_due: 'day_before' });
    const id = task('Ship it', '2026-12-10');
    const done = task('Done one', '2026-12-10');
    store.updateTask(YOU, done, { status: 'done' });
    const due = (iso: string) => dueNotices(db, iso, settings()).filter((n) => n.key.startsWith('due:'));
    expect(due(at('2026-12-09', '09:30')).map((n) => [n.key, n.body])).toEqual([[`due:${id}:2026-12-10`, 'Due tomorrow']]);
    expect(due(at('2026-12-10', '09:30'))).toEqual([]);
  });

  it('the summary goes out at the same notify_time as reminders: due today + slipped since yesterday', () => {
    const { db, task, settings } = seeded({ notify_time: '08:30', notify_overdue: false });
    task('Today A', '2026-12-10');
    task('Today B', '2026-12-10');
    task('Slipped', '2026-12-09');
    task('Old', '2026-12-01');
    expect(dueNotices(db, at('2026-12-10', '08:29'), settings())).toEqual([]);
    expect(dueNotices(db, at('2026-12-10', '08:30'), settings()).find((n) => n.key.startsWith('digest:'))).toEqual({
      key: 'digest:2026-12-10',
      title: 'Today',
      body: '2 due · 1 slipped',
      path: '/',
    });
  });

  it('one switch turns reminders and the summary off together; overdue alerts keep their own toggle', () => {
    const { db, task, settings } = seeded({ notify_daily: false, notify_overdue: true });
    task('Today', '2026-12-10');
    const late = task('Late', '2026-12-09');
    expect(dueNotices(db, at('2026-12-10', '10:00'), settings()).map((n) => n.key)).toEqual([`overdue:${late}:2026-12-09`]);
  });

  it('excluded projects stay out of reminders, the summary, overdue and review alerts', () => {
    const { db, store, task, settings } = seeded({ notify_overdue: true });
    task('Site today', '2026-12-10');
    store.createProject(YOU, { name: 'Quiet', areas: [{ name: 'Misc' }], firstMilestone: { name: 'M', due: '2026-12-31' } });
    const quiet = db.prepare("SELECT p.id AS pid, m.id AS mid FROM projects p JOIN milestones m ON m.project_id = p.id WHERE p.slug = 'quiet'").get() as { pid: string; mid: string };
    const q1 = store.createTask(YOU, quiet.mid, { title: 'Quiet today', start: '2026-12-10', end: '2026-12-10' }).id;
    store.createTask(YOU, quiet.mid, { title: 'Quiet late', start: '2026-12-09', end: '2026-12-09' });
    store.setSettings(YOU, { notify_excluded_projects: [quiet.pid] });
    const out = dueNotices(db, at('2026-12-10', '10:00'), settings());
    expect(out.map((n) => n.title)).toEqual(['Site today', 'Today']);
    expect(out.find((n) => n.key.startsWith('digest:'))!.body).toBe('1 due · 0 slipped');
    const seen: ReturnType<typeof reviewNotice>[] = [];
    const off = store.onChange((e) => seen.push(reviewNotice(db, e, settings())));
    store.updateTask({ actor: 'ai:codex' }, q1, { status: 'review' });
    off();
    expect(seen.filter(Boolean)).toEqual([]);
  });

  it('overdue fires once, the morning after the end date', () => {
    const { db, task, settings } = seeded({ notify_daily: false, notify_overdue: true });
    const id = task('Late', '2026-12-09');
    expect(dueNotices(db, at('2026-12-09', '20:00'), settings())).toEqual([]);
    const fired = dueNotices(db, at('2026-12-10', '09:00'), settings());
    expect(fired.map((n) => [n.key, n.body])).toEqual([[`overdue:${id}:2026-12-09`, 'Overdue']]);
    markSent(db, fired[0]!.key, at('2026-12-10', '09:00'));
    expect(dueNotices(db, at('2026-12-10', '10:00'), settings())).toEqual([]);
    expect(dueNotices(db, at('2026-12-11', '09:00'), settings())).toEqual([]);
  });

  it('overdue fires again when a rescheduled task slips a second time', () => {
    const { db, store, task, settings } = seeded({ notify_daily: false, notify_overdue: true });
    const id = task('Late', '2026-12-09');
    const first = dueNotices(db, at('2026-12-10', '09:00'), settings());
    markSent(db, first[0]!.key, at('2026-12-10', '09:00'));
    store.updateTask(YOU, id, { end: '2026-12-12' });
    expect(dueNotices(db, at('2026-12-13', '09:00'), settings()).map((n) => n.key)).toEqual([`overdue:${id}:2026-12-12`]);
  });

  it('review notice when an agent moves a task to review; not for you; off when notify_review is off', () => {
    const { store, db, task, settings } = seeded();
    const id = task('Draft copy', '2026-12-10');
    const seen: ReturnType<typeof reviewNotice>[] = [];
    const off = store.onChange((e) => seen.push(reviewNotice(db, e, settings())));
    store.updateTask({ actor: 'ai:codex' }, id, { status: 'review' });
    store.updateTask(YOU, id, { status: 'doing' });
    store.updateTask(YOU, id, { status: 'review' });
    off();
    const hits = seen.filter(Boolean);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ title: 'Draft copy', body: 'Ready for review', path: `/p/site/timeline?task=${id}` });
    expect(hits[0]!.key).toMatch(new RegExp(`^review:${id}:`));
    store.setSettings(YOU, { notify_review: false });
    store.updateTask(YOU, id, { status: 'doing' });
    const off2 = store.onChange((e) => seen.push(reviewNotice(db, e, settings())));
    store.updateTask({ actor: 'ai:codex' }, id, { status: 'review' });
    off2();
    expect(seen.filter(Boolean)).toHaveLength(1);
  });
});

describe('startNotices', () => {
  it('a notice nobody received is kept for the next tick; a delivered one is marked sent', () => {
    const { db, task, settings } = seeded({ notify_due: 'day', notify_time: '09:00' });
    task('Ship it', '2026-12-01');
    const clock = { now: () => '2026-12-01T09:00:00Z', today: () => '2026-12-01' };
    const got: string[] = [];
    let listening = false;
    const stop = startNotices(db, clock, (n) => (listening ? (got.push(n.key), true) : false));
    stop();
    expect(got).toEqual([]);
    expect(dueNotices(db, clock.now(), settings())).toHaveLength(2);
    listening = true;
    startNotices(db, clock, (n) => (listening ? (got.push(n.key), true) : false))();
    expect(got).toHaveLength(2);
    expect(dueNotices(db, clock.now(), settings())).toEqual([]);
  });
});
