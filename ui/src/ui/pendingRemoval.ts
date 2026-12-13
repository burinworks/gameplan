import { useSyncExternalStore } from 'react';
import { TOAST_MS, toast } from './toast';

let pending: ReadonlySet<string> = new Set();
const subs = new Set<() => void>();

function set(next: Set<string>) {
  pending = next;
  subs.forEach((f) => f());
}

function settle(id: string): boolean {
  if (!pending.has(id)) return false;
  const next = new Set(pending);
  next.delete(id);
  set(next);
  return true;
}

export function removeWithUndo(id: string, message: string, commit: () => void): void {
  if (pending.has(id)) return;
  set(new Set(pending).add(id));
  toast({
    message,
    duration: TOAST_MS,
    action: { label: 'Undo', onClick: () => void settle(id) },
    onExpire: () => {
      if (settle(id)) commit();
    },
  });
}

export function resetPendingRemovals(): void {
  set(new Set());
}

function subscribe(f: () => void) {
  subs.add(f);
  return () => void subs.delete(f);
}

export const usePendingRemovals = (): ReadonlySet<string> => useSyncExternalStore(subscribe, () => pending);
