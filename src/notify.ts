import type { DatabaseSync } from 'node:sqlite';
import { addDays, type Clock } from './clock.js';
import { sqlList, statusesIn } from './domain/lifecycle.js';
import { getSettings, type Settings } from './domain/settings.js';
import type { EventRow } from './domain/types.js';

export type Notice = { key: string; title: string; body: string; path: string; sound?: boolean };

const MINUTE = 60_000;

function local(nowIso: string, tz: string): { date: string; time: string } {
  const d = new Date(nowIso);
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
  return { date, time };
}

const taskPath = (slug: string, id: string) => `/p/${slug}/timeline?task=${encodeURIComponent(id)}`;

type OpenTask = { id: string; title: string; end: string; slug: string };

function openTasks(db: DatabaseSync, excluded: string[], where: string, ...args: string[]): OpenTask[] {
  return db
    .prepare(
      `SELECT t.id, t.title, t."end" AS "end", p.slug FROM tasks t
       JOIN milestones m ON m.id = t.milestone_id JOIN projects p ON p.id = m.project_id
       WHERE t.archived_at IS NULL AND m.archived_at IS NULL AND p.archived_at IS NULL AND p.status = 'active' AND p.is_demo = 0
         AND p.id NOT IN (SELECT value FROM json_each(?))
         AND t.status NOT IN (${sqlList(statusesIn('closed'))}) AND ${where}
       ORDER BY t."end", t.rowid`,
    )
    .all(JSON.stringify(excluded), ...args) as OpenTask[];
}

const sent = (db: DatabaseSync, key: string) => db.prepare('SELECT 1 FROM notices_sent WHERE key = ?').get(key) !== undefined;

export function markSent(db: DatabaseSync, key: string, at: string): boolean {
  return db.prepare('INSERT OR IGNORE INTO notices_sent (key, at) VALUES (?, ?)').run(key, at).changes > 0;
}

export function dueNotices(db: DatabaseSync, nowIso: string, s: Settings): Notice[] {
  const { date: today, time } = local(nowIso, s.time_zone);
  const out: Notice[] = [];
  const atOrAfter = (hhmm: string) => time >= hhmm;

  const remindersDue = atOrAfter(s.notify_reminders_time);
  const rem = s.notify_reminders_excluded;

  if (s.notify_reminders && remindersDue) {
    const end = s.notify_due === 'day_before' ? addDays(today, 1) : today;
    for (const t of openTasks(db, rem, `t.status != 'review' AND t."end" = ?`, end)) {
      out.push({ key: `due:${t.id}:${t.end}`, title: t.title, body: s.notify_due === 'day_before' ? 'Due tomorrow' : 'Due today', path: taskPath(t.slug, t.id) });
    }
  }

  if (s.notify_summary && atOrAfter(s.notify_summary_time)) {
    const sum = s.notify_summary_excluded;
    const due = openTasks(db, sum, `t."end" = ?`, today).length;
    const slipped = openTasks(db, sum, `t.status != 'review' AND t."end" = ?`, addDays(today, -1)).length;
    out.push({ key: `digest:${today}`, title: 'Today', body: `${due} due · ${slipped} slipped`, path: '/' });
  }

  if (s.notify_overdue && remindersDue) {
    for (const t of openTasks(db, rem, `t.status != 'review' AND t."end" = ?`, addDays(today, -1))) {
      out.push({ key: `overdue:${t.id}:${t.end}`, title: t.title, body: 'Overdue', path: taskPath(t.slug, t.id) });
    }
  }

  return out.filter((n) => !sent(db, n.key));
}

export function reviewNotice(db: DatabaseSync, e: EventRow, s: Settings): Notice | null {
  if (!s.notify_review || e.entity !== 'task' || !e.actor.startsWith('ai:')) return null;
  if (e.after?.status !== 'review' || e.before?.status === 'review') return null;
  const t = db
    .prepare('SELECT t.title, p.slug, p.id AS pid FROM tasks t JOIN milestones m ON m.id = t.milestone_id JOIN projects p ON p.id = m.project_id WHERE t.id = ?')
    .get(e.entityId) as { title: string; slug: string; pid: string } | undefined;
  if (!t || s.notify_reminders_excluded.includes(t.pid)) return null;
  return { key: `review:${e.entityId}:${e.id}`, title: t.title, body: 'Ready for review', path: taskPath(t.slug, e.entityId) };
}

export type Delivery = 'sent' | 'duplicate' | 'undelivered' | 'held';

export function deliverNotice(db: DatabaseSync, clock: Clock, emit: (n: Notice) => boolean, n: Notice): Delivery {
  if (sent(db, n.key)) return 'duplicate';
  if (!emit(n)) return 'undelivered';
  markSent(db, n.key, clock.now());
  return 'sent';
}

export const HELD_MAX = 50;

export interface NoticeDesk {
  send(n: Notice, still?: () => boolean): Delivery;
  flush(): void;
  held(): number;
  stop(): void;
}

const inReview = (db: DatabaseSync, taskId: string) => (db.prepare('SELECT status FROM tasks WHERE id = ?').get(taskId) as { status: string } | undefined)?.status === 'review';

export function startNotices(
  db: DatabaseSync,
  clock: Clock,
  emit: (n: Notice) => boolean,
  onChange?: (fn: (e: EventRow) => void) => () => void,
): NoticeDesk {
  const held = new Map<string, { n: Notice; still: () => boolean }>();
  const send = (n: Notice, still?: () => boolean): Delivery => {
    const d = deliverNotice(db, clock, emit, n);
    if (d !== 'undelivered' || !still) {
      held.delete(n.key);
      return d;
    }
    held.delete(n.key);
    held.set(n.key, { n, still });
    while (held.size > HELD_MAX) held.delete(held.keys().next().value!);
    return 'held';
  };
  const flush = () => {
    for (const [key, h] of [...held]) {
      if (!h.still() || deliverNotice(db, clock, emit, h.n) !== 'undelivered') held.delete(key);
    }
  };
  const tick = () => {
    try {
      flush();
      for (const n of dueNotices(db, clock.now(), getSettings(db))) send(n);
    } catch (err) {
      console.error('gameplan: notices', err);
    }
  };
  tick();
  const timer = setInterval(tick, MINUTE);
  const off = onChange?.((e) => {
    try {
      const n = reviewNotice(db, e, getSettings(db));
      if (n) send(n, () => inReview(db, e.entityId));
    } catch (err) {
      console.error('gameplan: review notice', err);
    }
  });
  return {
    send,
    flush,
    held: () => held.size,
    stop: () => {
      clearInterval(timer);
      off?.();
      held.clear();
    },
  };
}
