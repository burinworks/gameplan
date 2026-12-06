import { useSyncExternalStore } from 'react';
import { MOTION } from './motion';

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
  leaving: boolean;
}

interface Entry extends Toast {
  duration: number;
  onExpire?: () => void;
  timer?: ReturnType<typeof setTimeout>;
  gone?: ReturnType<typeof setTimeout>;
  endsAt: number;
  left: number;
}

let entries: Entry[] = [];
let snapshot: Toast[] = [];
let nextId = 1;
let paused = false;
const subs = new Set<() => void>();

function publish() {
  snapshot = entries.map(({ id, kind, message, action, leaving }) => ({ id, kind, message, action, leaving }));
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
      if (same.leaving) {
        clearTimeout(same.gone);
        same.leaving = false;
        same.onExpire = input.onExpire;
        publish();
      }
      arm(same, duration);
      return same.id;
    }
  }
  const e: Entry = { id: nextId++, kind, message: input.message, action: input.action, leaving: false, duration, onExpire: input.onExpire, endsAt: 0, left: duration };
  entries = [...entries, e];
  arm(e, duration);
  let live = entries.filter((x) => !x.leaving);
  while (live.length > TOAST_MAX) {
    dismissToast(live[0]!.id);
    live = entries.filter((x) => !x.leaving);
  }
  publish();
  return e.id;
}

function remove(id: number): Entry | undefined {
  const e = entries.find((x) => x.id === id);
  if (!e || e.leaving) return undefined;
  clearTimeout(e.timer);
  e.leaving = true;
  e.gone = setTimeout(() => {
    entries = entries.filter((x) => x !== e);
    publish();
  }, MOTION.d2);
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
  for (const e of entries.filter((x) => x.kind === 'error' && !x.leaving)) dismissToast(e.id);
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
  for (const e of entries) if (!e.leaving) arm(e, e.left);
}

export function resetToasts(): void {
  for (const e of entries) {
    clearTimeout(e.timer);
    clearTimeout(e.gone);
  }
  entries = [];
  paused = false;
  publish();
}

function subscribe(f: () => void) {
  subs.add(f);
  return () => void subs.delete(f);
}
export const useToasts = (): Toast[] => useSyncExternalStore(subscribe, () => snapshot);

export const latestError = (): string | null => [...snapshot].reverse().find((t) => t.kind === 'error' && !t.leaving)?.message ?? null;
export const useLatestError = (): string | null => useSyncExternalStore(subscribe, latestError);
