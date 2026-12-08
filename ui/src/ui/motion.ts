import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';

export const MOTION = { press: 100, d1: 120, d2: 160, d3: 220, seg: 200, tipIn: 125, tipDelay: 400, tipGrace: 300, copied: 1200 } as const;

export type PresenceState = 'open' | 'closing';

let skipExit = false;
let skipTimer: ReturnType<typeof setTimeout> | null = null;

export function skipNextExit(): void {
  skipExit = true;
  if (skipTimer) clearTimeout(skipTimer);
  skipTimer = setTimeout(() => {
    skipExit = false;
    skipTimer = null;
  }, 0);
}

export function usePresence(open: boolean, exitMs: number): { mounted: boolean; state: PresenceState; end: () => void } {
  const [prev, setPrev] = useState(open);
  const [leaving, setLeaving] = useState(false);
  if (prev !== open) {
    setPrev(open);
    setLeaving(!open);
  }

  useLayoutEffect(() => {
    if (open) return;
    if (skipExit) setLeaving(false);
  }, [open]);

  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setLeaving(false), exitMs);
    return () => clearTimeout(t);
  }, [leaving, exitMs]);

  const end = useCallback(() => setLeaving(false), []);
  if (open) return { mounted: true, state: 'open', end };
  return { mounted: leaving, state: 'closing', end };
}

export function useDeferredClose(onClose: () => void, exitMs: number): { closing: boolean; close: () => void } {
  const [closing, setClosing] = useState(false);
  const cb = useRef(onClose);
  cb.current = onClose;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const close = useCallback(() => {
    if (timer.current) return;
    setClosing(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      setClosing(false);
      cb.current();
    }, exitMs);
  }, [exitMs]);

  return { closing, close };
}

export type LeaveState = 'new' | 'open' | 'closing';

interface LeaveRow<T> {
  key: string;
  item: T;
  state: LeaveState;
}

export function useLeavingList<T>(items: T[], key: (t: T) => string, exitMs: number, ready = true): { item: T; state: LeaveState }[] {
  const committed = useRef<LeaveRow<T>[] | null>(null);
  const committedSig = useRef('');
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const [, force] = useReducer((n: number) => n + 1, 0);

  const prev = ready ? committed.current : null;
  const sig = items.map(key).join('\u0000');
  const before = new Map(prev?.map((r) => [r.key, r.state]));
  const rows: LeaveRow<T>[] = items.map((item) => {
    const k = key(item);
    const was = before.get(k);
    const state: LeaveState = !prev ? 'open' : was === undefined ? 'new' : was === 'new' && sig === committedSig.current ? 'new' : 'open';
    return { key: k, item, state };
  });
  if (prev) {
    const present = new Set(rows.map((r) => r.key));
    let after: string | null = null;
    for (const r of prev) {
      if (!present.has(r.key)) {
        const at = after === null ? 0 : rows.findIndex((x) => x.key === after) + 1;
        rows.splice(at, 0, { key: r.key, item: r.item, state: 'closing' });
      }
      after = r.key;
    }
  }

  useLayoutEffect(() => {
    if (!ready) {
      committed.current = null;
      return;
    }
    committed.current = rows;
    committedSig.current = sig;
    const closing = new Set(rows.filter((r) => r.state === 'closing').map((r) => r.key));
    for (const [k, t] of timers.current) {
      if (!closing.has(k)) {
        clearTimeout(t);
        timers.current.delete(k);
      }
    }
    for (const k of closing) {
      if (timers.current.has(k)) continue;
      timers.current.set(
        k,
        setTimeout(() => {
          timers.current.delete(k);
          committed.current = (committed.current ?? []).filter((r) => r.key !== k);
          force();
        }, exitMs),
      );
    }
  });

  useEffect(() => {
    const map = timers.current;
    return () => {
      for (const t of map.values()) clearTimeout(t);
      map.clear();
    };
  }, []);

  return rows.map(({ item, state }) => ({ item, state }));
}
