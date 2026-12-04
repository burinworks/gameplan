import { useSyncExternalStore } from 'react';

export const TOAST_MS = 6000;
export const TOAST_MAX = 3;

export type ToastKind = 'error' | 'info' | 'success';

export interface ToastInput {
  message: string;
  kind?: ToastKind;
  action?: { label: string; onClick: () => void };
  duration?: number;
  onExpire?: () => void;
}

export interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
  action?: { label: string; onClick: () => void };
}

interface Entry extends Toast {
  duration: number;
  onExpire?: () => void;
  timer?: ReturnType<typeof setTimeout>;
  endsAt: number;
  left: number;
}

let entries: Entry[] = [];
let snapshot: Toast[] = [];
let nextId = 1;
let paused = false;
const subs = new Set<() => void>();

function publish() {
  snapshot = entries.map(({ id, kind, message, action }) => ({ id, kind, message, action }));
  subs.forEach((f) => f());
}

function arm(e: Entry, ms: number) {
  clearTimeout(e.timer);
  e.left = ms;
  e.endsAt = Date.now() + ms;
  if (!paused) e.timer = setTimeout(() => dismissToast(e.id), ms);
}

export function toast(input: ToastInput): number {
  const kind = input.kind ?? 'info';
  const duration = input.duration ?? TOAST_MS;
  if (!input.action) {
    const same = entries.find((e) => !e.action && e.kind === kind && e.message === input.message);
    if (same) {
      arm(same, duration);
      return same.id;
    }
  }
  const e: Entry = { id: nextId++, kind, message: input.message, action: input.action, duration, onExpire: input.onExpire, endsAt: 0, left: duration };
  entries = [...entries, e];
  arm(e, duration);
  while (entries.length > TOAST_MAX) dismissToast(entries[0]!.id);
  publish();
  return e.id;
}

function remove(id: number): Entry | undefined {
  const e = entries.find((x) => x.id === id);
  if (!e) return undefined;
  clearTimeout(e.timer);
  entries = entries.filter((x) => x.id !== id);
  publish();
  return e;
}

export function dismissToast(id: number): void {
  remove(id)?.onExpire?.();
}

export function actOnToast(id: number): void {
  remove(id)?.action?.onClick();
}

export function clearErrorToasts(): void {
  for (const e of entries.filter((x) => x.kind === 'error')) dismissToast(e.id);
}

export function pauseToasts(): void {
  if (paused) return;
  paused = true;
  const now = Date.now();
  for (const e of entries) {
    clearTimeout(e.timer);
    e.left = Math.max(0, e.endsAt - now);
  }
}
export function resumeToasts(): void {
  if (!paused) return;
  paused = false;
  for (const e of entries) arm(e, e.left);
}

export function resetToasts(): void {
  for (const e of entries) clearTimeout(e.timer);
  entries = [];
  paused = false;
  publish();
}

function subscribe(f: () => void) {
  subs.add(f);
  return () => void subs.delete(f);
}
export const useToasts = (): Toast[] => useSyncExternalStore(subscribe, () => snapshot);

export const latestError = (): string | null => [...snapshot].reverse().find((t) => t.kind === 'error')?.message ?? null;
export const useLatestError = (): string | null => useSyncExternalStore(subscribe, latestError);
