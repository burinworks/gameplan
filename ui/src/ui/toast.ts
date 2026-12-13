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

type Timer = ReturnType<typeof setTimeout>;

export type ToastLife = { kind: 'running'; endsAt: number; timer: Timer } | { kind: 'held'; left: number } | { kind: 'leaving'; gone: Timer };

interface Entry {
  id: number;
  kind: ToastKind;
  message: string;
  action?: { label: string; onClick: () => void };
  onExpire?: () => void;
  life: ToastLife;
}

let entries: Entry[] = [];
let snapshot: Toast[] = [];
let nextId = 1;
let paused = false;
const subs = new Set<() => void>();

const isLeaving = (e: Entry) => e.life.kind === 'leaving';

function publish() {
  snapshot = entries.map((e) => ({ id: e.id, kind: e.kind, message: e.message, action: e.action, leaving: isLeaving(e) }));
  subs.forEach((f) => f());
}

function stopClock(e: Entry) {
  if (e.life.kind === 'running') clearTimeout(e.life.timer);
  if (e.life.kind === 'leaving') clearTimeout(e.life.gone);
}

function arm(e: Entry, ms: number) {
  stopClock(e);
  e.life = paused ? { kind: 'held', left: ms } : { kind: 'running', endsAt: Date.now() + ms, timer: setTimeout(() => dismissToast(e.id), ms) };
}

export function toast(input: ToastInput): number {
  const kind = input.kind ?? 'info';
  const duration = input.duration ?? TOAST_MS;
  if (!input.action) {
    const same = entries.find((e) => !e.action && e.kind === kind && e.message === input.message);
    if (same) {
      const back = isLeaving(same);
      if (back) same.onExpire = input.onExpire;
      arm(same, duration);
      if (back) publish();
      return same.id;
    }
  }
  const e: Entry = { id: nextId++, kind, message: input.message, action: input.action, onExpire: input.onExpire, life: { kind: 'held', left: duration } };
  entries = [...entries, e];
  arm(e, duration);
  let live = entries.filter((x) => !isLeaving(x));
  while (live.length > TOAST_MAX) {
    dismissToast(live[0]!.id);
    live = entries.filter((x) => !isLeaving(x));
  }
  publish();
  return e.id;
}

function remove(id: number): Entry | undefined {
  const e = entries.find((x) => x.id === id);
  if (!e || isLeaving(e)) return undefined;
  stopClock(e);
  e.life = {
    kind: 'leaving',
    gone: setTimeout(() => {
      entries = entries.filter((x) => x !== e);
      publish();
    }, MOTION.d2),
  };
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
  for (const e of entries.filter((x) => x.kind === 'error' && !isLeaving(x))) dismissToast(e.id);
}

export function pauseToasts(): void {
  if (paused) return;
  paused = true;
  const now = Date.now();
  for (const e of entries)
    if (e.life.kind === 'running') {
      clearTimeout(e.life.timer);
      e.life = { kind: 'held', left: Math.max(0, e.life.endsAt - now) };
    }
}
export function resumeToasts(): void {
  if (!paused) return;
  paused = false;
  for (const e of entries) if (e.life.kind === 'held') arm(e, e.life.left);
}

export function resetToasts(): void {
  for (const e of entries) stopClock(e);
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
