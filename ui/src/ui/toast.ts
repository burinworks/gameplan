import { useSyncExternalStore } from 'react';

export const TOAST_MS = 6000; // --gp-undo
/** At most this many toasts show at once; a newer one pushes the oldest out (which counts as it expiring). */
export const TOAST_MAX = 3;

export type ToastKind = 'error' | 'info' | 'success';

export interface ToastInput {
  message: string;
  kind?: ToastKind;
  /** One button on the toast, e.g. Undo. Pressing it closes the toast without calling onExpire. */
  action?: { label: string; onClick: () => void };
  duration?: number;
  /** Called once when the toast goes away without its action: timed out, closed with ×, or pushed out. */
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

/** Shows a toast and returns its id. An error or notice already showing with the same text is not repeated; its clock restarts. */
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

/** Closes a toast as if it timed out: its onExpire runs. */
export function dismissToast(id: number): void {
  remove(id)?.onExpire?.();
}

/** Presses a toast's action: the toast closes and onExpire does not run. */
export function actOnToast(id: number): void {
  remove(id)?.action?.onClick();
}

/** Closes every error toast (a later request went through). */
export function clearErrorToasts(): void {
  for (const e of entries.filter((x) => x.kind === 'error')) dismissToast(e.id);
}

/** Hovering the stack holds every clock; leaving starts them again with the time they had left. */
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

/** Drops every toast without calling anything (tests). */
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

/** The newest error toast's text, or null. */
export const latestError = (): string | null => [...snapshot].reverse().find((t) => t.kind === 'error')?.message ?? null;
export const useLatestError = (): string | null => useSyncExternalStore(subscribe, latestError);
