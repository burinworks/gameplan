type Status = 'todo' | 'doing' | 'review' | 'done' | 'cancelled' | 'conflict';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_MS = 86_400_000;

function parse(d: string): { y: number; m: number; d: number } {
  const [y, m, day] = d.slice(0, 10).split('-').map(Number);
  return { y: y!, m: m! - 1, d: day! };
}

function dayNumber(d: string): number {
  const p = parse(d);
  return Math.round(Date.UTC(p.y, p.m, p.d) / DAY_MS);
}

export function fmtDate(d: string, today: string): string {
  const p = parse(d);
  const base = `${MONTHS[p.m]} ${p.d}`;
  return p.y === parse(today).y ? base : `${base}, ${p.y}`;
}

export function fmtDayDate(d: string, today: string): string {
  const p = parse(d);
  const wd = new Date(Date.UTC(p.y, p.m, p.d)).getUTCDay();
  const base = `${WEEKDAYS[wd]!.slice(0, 3)}, ${MONTHS[p.m]} ${p.d}`;
  return p.y === parse(today).y ? base : `${base}, ${p.y}`;
}

export function fmtHeaderDate(d: string): string {
  const p = parse(d);
  const wd = new Date(Date.UTC(p.y, p.m, p.d)).getUTCDay();
  return `${WEEKDAYS[wd]}, ${p.d} ${MONTHS_LONG[p.m]}`;
}

export function fmtRange(a: string | null, b: string | null, today: string): string {
  if (!a && !b) return '—';
  return `${a ? fmtDate(a, today) : '—'} → ${b ? fmtDate(b, today) : '—'}`;
}

export function fmtAgo(iso: string, now: Date): string {
  const t = new Date(iso);
  const diff = now.getTime() - t.getTime();
  const min = Math.floor(diff / 60_000);
  if (min < 1) return 'now';
  if (min < 60) return `${min}m`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours}h`;
  const days = dayNumber(now.toISOString()) - dayNumber(t.toISOString());
  if (days <= 1) return 'yesterday';
  if (days < 7) return `${days}d`;
  return fmtDate(t.toISOString().slice(0, 10), now.toISOString().slice(0, 10));
}

export function fmtActor(actor: string): string {
  if (actor === 'you') return 'You';
  if (actor === 'demo') return 'Demo';
  if (actor.startsWith('ai:')) return actor.slice(3).trim() || 'Agent';
  return actor || 'Agent';
}

export function fmtActorAt(actor: string, iso: string, now: Date): string {
  return `${fmtActor(actor)} · ${fmtAgo(iso, now)}`;
}

export function fmtLate(days: number): string {
  return `${days} ${days === 1 ? 'day' : 'days'} late`;
}

export function fmtDue(d: string, today: string): string {
  const diff = dayNumber(d) - dayNumber(today);
  if (diff === 0) return 'due today';
  if (diff === 1) return 'due tomorrow';
  return fmtDate(d, today);
}

export function fmtTodos(done: number, total: number): string {
  return `${done}/${total} to-dos`;
}

export function fmtPct(p: number): string {
  return `${Math.round(p)}%`;
}

export function executorLabel(e: 'manual' | 'ai' | 'together'): 'Me' | 'AI' | 'Together' {
  return e === 'manual' ? 'Me' : e === 'ai' ? 'AI' : 'Together';
}

const STATUS_LABELS: Record<Status, string> = {
  todo: 'To do',
  doing: 'Doing',
  review: 'Review',
  done: 'Done',
  cancelled: 'Cancelled',
  conflict: 'Conflict',
};

export function statusLabel(s: Status): string {
  return STATUS_LABELS[s] ?? s;
}

const cap = (s: string): string => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

export function errorLine(e: { code: string; message: string }): string {
  if (e.code === 'conflict') return e.message.startsWith('Project is archived') ? e.message : 'Changed since — reload to see the latest';
  if (e.message.includes('cycle')) return 'Would create a loop';
  if (e.code === 'network') return "Gameplan engine isn't running";
  if (e.code === 'forbidden') return cap(e.message);
  return cap(e.message.replace(/\.+$/, ''));
}

export type TimeFormat = '24h' | '12h';
export interface DateTimePrefs {
  dateFormat?: string;
  timeFormat?: TimeFormat;
}
export const DEFAULT_DATE_FORMAT = 'DD/MM/YYYY';

const pad = (n: number) => String(n).padStart(2, '0');

export function fmtPattern(d: Date, pattern: string): string {
  return pattern.replace(/YYYY|MMMM|MMM|MM|DD|D|M/g, (t) => {
    switch (t) {
      case 'YYYY':
        return String(d.getFullYear());
      case 'MMMM':
        return MONTHS_LONG[d.getMonth()]!;
      case 'MMM':
        return MONTHS[d.getMonth()]!;
      case 'MM':
        return pad(d.getMonth() + 1);
      case 'M':
        return String(d.getMonth() + 1);
      case 'DD':
        return pad(d.getDate());
      default:
        return String(d.getDate());
    }
  });
}

export function fmtTime(d: Date, format: TimeFormat = '24h'): string {
  if (format === '24h') return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const h = d.getHours() % 12 || 12;
  return `${h}:${pad(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
}

const localDay = (d: Date) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);

export function fmtStamp(iso: string, now: Date, prefs: DateTimePrefs = {}): string {
  const t = new Date(iso);
  const min = Math.floor((now.getTime() - t.getTime()) / 60_000);
  if (min < 2) return 'now';
  if (min < 60) return `${min} minutes ago`;
  const time = fmtTime(t, prefs.timeFormat);
  const days = localDay(now) - localDay(t);
  if (days === 0) return `today ${time}`;
  if (days === 1) return `yesterday ${time}`;
  return `${fmtPattern(t, prefs.dateFormat ?? DEFAULT_DATE_FORMAT)} ${time}`;
}

export const DATE_FORMATS = ['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD', 'D MMM YYYY', 'DD.MM.YYYY'] as const;

export function systemDatePattern(): string {
  const parts = new Intl.DateTimeFormat(undefined, { day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(new Date(2026, 11, 31));
  return parts.map((p) => (p.type === 'day' ? 'DD' : p.type === 'month' ? 'MM' : p.type === 'year' ? 'YYYY' : p.value)).join('');
}

export function systemTimeFormat(): TimeFormat {
  const hc = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hourCycle;
  return hc === 'h11' || hc === 'h12' ? '12h' : '24h';
}

export function resolvePrefs(dateFormat: string | undefined, timeFormat: string | undefined): DateTimePrefs {
  return {
    dateFormat: !dateFormat || dateFormat === 'system' ? (dateFormat ? systemDatePattern() : DEFAULT_DATE_FORMAT) : dateFormat,
    timeFormat: timeFormat === 'system' ? systemTimeFormat() : timeFormat === '12h' ? '12h' : '24h',
  };
}
