import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Clock } from '../src/clock.js';
import { getSettings } from '../src/domain/settings.js';
import { purgeInbox, startMaintenance } from '../src/maintenance.js';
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
