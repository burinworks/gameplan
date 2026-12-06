import { type WeekStart } from '../../../src/clock';
export type Zoom = 'day' | 'week' | 'month';
export type TimelineVariant = 'home' | 'project';

export const DAY_W: Record<Zoom, number> = { day: 40, week: 16, month: 6 };
export const PROJECT_DAY_W: Record<Zoom, number> = { day: 40, week: 13, month: 6 };
export const ROW_PITCH = 46;
export const PROJECT_ROW_PITCH = 40;
export const BAR_H = 26;
export const PROJECT_BAR_H = 24;
export const PROJECT_GROUP_H = 38;
export const HOME_GROUP_H = 30;
export const BAR_GAP = 8;
export const STRIP_H = 32;
export const TODAY_LANE_H = 16;
export const HEADER_H = STRIP_H + TODAY_LANE_H;

const MS_DAY = 86_400_000;

function toMs(d: string): number {
  const [y = 0, m = 1, day = 1] = d.split('-').map(Number);
  return Date.UTC(y, m - 1, day);
}

function fromMs(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(d: string, n: number): string {
  return fromMs(toMs(d) + n * MS_DAY);
}

export function dayIndex(from: string, d: string): number {
  return Math.round((toMs(d) - toMs(from)) / MS_DAY);
}

export function barGeom(
  start: string,
  end: string,
  from: string,
  to: string,
  dayW: number,
): { x: number; w: number; clippedStart: boolean; clippedEnd: boolean } | null {
  const s = dayIndex(from, start);
  const e = dayIndex(from, end);
  const last = dayIndex(from, to);
  if (e < 0 || s > last) return null;
  const clippedStart = s < 0;
  const clippedEnd = e > last;
  const cs = Math.max(s, 0);
  const ce = Math.min(e, last);
  const days = ce - cs + 1;
  return {
    x: cs * dayW,
    w: Math.max(days * dayW - BAR_GAP, dayW - 2),
    clippedStart,
    clippedEnd,
  };
}

export function todayX(from: string, today: string, dayW: number): number {
  return dayIndex(from, today) * dayW;
}

export function dayWidth(zoom: Zoom, variant: TimelineVariant = 'home'): number {
  return (variant === 'project' ? PROJECT_DAY_W : DAY_W)[zoom];
}

const JS_DOW: Record<WeekStart, number> = { mon: 1, sun: 0, sat: 6 };

export function weekStartOf(d: string, weekStart: WeekStart): string {
  const startDow = JS_DOW[weekStart];
  const back = (weekday(d) - startDow + 7) % 7;
  return addDays(d, -back);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function parts(d: string): { y: number; m: number; day: number } {
  const [y = 0, m = 1, day = 1] = d.split('-').map(Number);
  return { y, m, day };
}

function weekday(d: string): number {
  return new Date(toMs(d)).getUTCDay();
}

export function monthYear(d: string): string {
  const { y, m } = parts(d);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

export interface Tick {
  x: number;
  label: string;
  month?: true;
}

export function weekTicks(from: string, to: string, dayW: number, weekStart: WeekStart): Tick[] {
  const startDow = JS_DOW[weekStart];
  const last = dayIndex(from, to);
  const out: Tick[] = [];
  let prevMonth = -1;
  for (let i = 0; i <= last; i++) {
    const d = addDays(from, i);
    if (weekday(d) !== startDow) continue;
    const { m, day } = parts(d);
    out.push(m !== prevMonth ? { x: i * dayW, label: `${MONTHS[m - 1]} ${day}`, month: true } : { x: i * dayW, label: String(day) });
    prevMonth = m;
  }
  return out;
}

export function dayTicks(from: string, to: string, dayW: number): Tick[] {
  const last = dayIndex(from, to);
  const out: Tick[] = [];
  for (let i = 0; i <= last; i++) {
    const { m, day } = parts(addDays(from, i));
    out.push(day === 1 ? { x: i * dayW, label: `${MONTHS[m - 1]} ${day}`, month: true } : { x: i * dayW, label: String(day) });
  }
  return out;
}

export function monthTicks(from: string, to: string, dayW: number, today: string): Tick[] {
  const last = dayIndex(from, to);
  const thisYear = parts(today).y;
  const out: Tick[] = [];
  for (let i = 0; i <= last; i++) {
    const { y, m, day } = parts(addDays(from, i));
    if (day !== 1) continue;
    out.push({ x: i * dayW, label: y === thisYear ? MONTHS[m - 1]! : `${MONTHS[m - 1]} ${y}` });
  }
  return out;
}

export function minorLines(from: string, to: string, dayW: number, weekStart: WeekStart): number[] {
  const startDow = JS_DOW[weekStart];
  const last = dayIndex(from, to);
  const out: number[] = [];
  for (let i = 0; i <= last; i++) {
    const d = addDays(from, i);
    if (weekday(d) === startDow && parts(d).day !== 1) out.push(i * dayW);
  }
  return out;
}

export function ticksFor(zoom: Zoom, from: string, to: string, dayW: number, weekStart: WeekStart, today: string): Tick[] {
  if (zoom === 'day') return dayTicks(from, to, dayW);
  if (zoom === 'month') return monthTicks(from, to, dayW, today);
  return weekTicks(from, to, dayW, weekStart);
}

export const EXTEND_DAYS: Record<Zoom, number> = { day: 42, week: 91, month: 365 };

export function weekendCols(from: string, to: string, dayW: number): { x: number; w: number }[] {
  const last = dayIndex(from, to);
  const out: { x: number; w: number }[] = [];
  for (let i = 0; i <= last; i++) {
    const dow = weekday(addDays(from, i));
    if (dow === 6) {
      const days = i + 1 <= last ? 2 : 1;
      out.push({ x: i * dayW, w: days * dayW });
    } else if (dow === 0 && i === 0) {
      out.push({ x: 0, w: dayW });
    }
  }
  return out;
}

export type Pt = [number, number];

export function routeLink(
  a: { x2: number; y: number },
  b: { x1: number; y: number },
  pitch: number,
  barH: number,
): { pts: Pt[]; head: 'right' | 'down' | 'up' } {
  if (b.x1 - a.x2 >= 12) {
    if (a.y === b.y) return { pts: [[a.x2, a.y], [b.x1 - 2, b.y]], head: 'right' };
    return { pts: [[a.x2, a.y], [b.x1 - 8, a.y], [b.x1 - 8, b.y], [b.x1 - 2, b.y]], head: 'right' };
  }
  const down = b.y > a.y;
  const gapY = down ? b.y - pitch / 2 : b.y + pitch / 2;
  const endY = down ? b.y - barH / 2 : b.y + barH / 2;
  return {
    pts: [[a.x2, a.y], [a.x2 + 6, a.y], [a.x2 + 6, gapY], [b.x1 + 10, gapY], [b.x1 + 10, endY]],
    head: down ? 'down' : 'up',
  };
}

const num = (n: number): string => String(Math.round(n * 100) / 100);

export function roundedPath(pts: Pt[], r = 4): string {
  const first = pts[0];
  if (!first) return '';
  let d = `M${num(first[0])} ${num(first[1])}`;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i]!;
    const prev = pts[i - 1]!;
    const next = pts[i + 1];
    if (!next) {
      d += ` L${num(p[0])} ${num(p[1])}`;
      continue;
    }
    const lenIn = Math.abs(p[0] - prev[0]) + Math.abs(p[1] - prev[1]);
    const lenOut = Math.abs(next[0] - p[0]) + Math.abs(next[1] - p[1]);
    const rr = Math.min(r, lenIn / 2, lenOut / 2);
    const ux = Math.sign(p[0] - prev[0]);
    const uy = Math.sign(p[1] - prev[1]);
    const vx = Math.sign(next[0] - p[0]);
    const vy = Math.sign(next[1] - p[1]);
    d += ` L${num(p[0] - ux * rr)} ${num(p[1] - uy * rr)} Q${num(p[0])} ${num(p[1])} ${num(p[0] + vx * rr)} ${num(p[1] + vy * rr)}`;
  }
  return d;
}

export function collapseLinks<L extends { fromId: string; toId: string; bad: boolean }>(
  links: L[],
  groupOf: Map<string, string>,
  collapsed: Set<string>,
  anchorOf: (groupId: string) => string,
): L[] {
  const map = (id: string): string => {
    const g = groupOf.get(id);
    return g !== undefined && collapsed.has(g) ? anchorOf(g) : id;
  };
  const out = new Map<string, L>();
  for (const l of links) {
    const fromId = map(l.fromId);
    const toId = map(l.toId);
    if (fromId === toId) continue;
    const key = `${fromId}>${toId}`;
    const prev = out.get(key);
    if (prev) {
      if (l.bad && !prev.bad) out.set(key, { ...prev, bad: true });
    } else out.set(key, { ...l, fromId, toId });
  }
  return [...out.values()];
}

export function riskPath(bar: { x2: number; top: number }, diamond: { x: number; y: number; r: number }): string {
  return `M${bar.x2} ${bar.top} V${diamond.y} H${diamond.x + diamond.r}`;
}

export function dragDates(
  kind: 'move' | 'start' | 'end',
  orig: { start: string; end: string },
  dxPx: number,
  dayW: number,
): { start: string; end: string } {
  const delta = Math.round(dxPx / dayW);
  if (kind === 'move') return { start: addDays(orig.start, delta), end: addDays(orig.end, delta) };
  if (kind === 'start') {
    const s = addDays(orig.start, delta);
    return { start: s > orig.end ? orig.end : s, end: orig.end };
  }
  const e = addDays(orig.end, delta);
  return { start: orig.start, end: e < orig.start ? orig.start : e };
}

export function labelFits(label: string, w: number, extra = 0): boolean {
  return w >= 9 + (label.length + extra) * 6.6 + 8;
}

export function pctText(pct: number): string {
  return `${Math.round(Math.min(100, Math.max(0, pct)))}%`;
}

export function pctChars(pct: number | undefined): number {
  return pct === undefined ? 0 : pctText(pct).length + 1;
}

export function pctFits(pct: number, w: number): boolean {
  return w >= 16 + pctText(pct).length * 6.6;
}

export const LABEL_GAP = 18;
const LANE_GAP = 4;

export function barExtent(x: number, w: number, label: string, extra = 0): number {
  return labelFits(label, w, extra) ? x + w : x + w + LABEL_GAP + label.length * 6.6 + 4;
}

export function assignLanes(spans: { x: number; end: number }[]): { lanes: number[]; count: number } {
  const order = spans.map((_, i) => i).sort((a, b) => spans[a]!.x - spans[b]!.x || a - b);
  const laneEnd: number[] = [];
  const lanes: number[] = new Array(spans.length).fill(0);
  for (const i of order) {
    const sp = spans[i]!;
    let lane = laneEnd.findIndex((e) => e + LANE_GAP <= sp.x);
    if (lane < 0) lane = laneEnd.length;
    laneEnd[lane] = sp.end;
    lanes[i] = lane;
  }
  return { lanes, count: Math.max(1, laneEnd.length) };
}
