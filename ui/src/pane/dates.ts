const RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY = 86_400_000;

export function isDate(s: string): boolean {
  if (!RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function addDays(s: string, n: number): string {
  return new Date(Date.parse(`${s}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}

export const LENGTHS = [1, 7, 14] as const;

export function defaultTaskStart(milestoneStart: string | null | undefined, today: string): string {
  if (milestoneStart) return milestoneStart > today ? milestoneStart : today;
  return addDays(today, 1);
}

export function lengthDays(start: string, end: string): number {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / DAY) + 1;
}

export const START_BEFORE_DUE = 'Start must be before the due date';

export function suggestedRange(dues: (string | null)[], today: string, picked: { start?: string | null; due?: string | null } = {}): { start: string; due: string } {
  const last = dues.filter((d): d is string => !!d).sort().pop();
  const tomorrow = addDays(today, 1);
  const auto = addDays(last ?? today, 14);
  const due = picked.due || (auto < tomorrow ? tomorrow : auto);
  if (picked.start) return { start: picked.start, due };
  const next = last && last >= today ? addDays(last, 1) : today;
  return { start: next < due ? next : addDays(due, -1), due };
}
