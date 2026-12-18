import type { QueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { setErrorLine, useHome } from './hooks';
import { errorLine } from '../lib/format';
import { api, ApiError } from './client';
import type { EventRow } from './types';

interface ESLike {
  readyState?: number;
  addEventListener(type: string, cb: (e: { data?: string }) => void): void;
  close(): void;
}
type ESCtor = new (url: string) => ESLike;

export interface LiveOptions {
  url?: string;
  debounceMs?: number;
  EventSource?: ESCtor;
}

const HIGHLIGHT_MS = 1200;

function store<S>(initial: S) {
  let state = initial;
  const subs = new Set<() => void>();
  return {
    get: () => state,
    set(next: S) {
      state = next;
      subs.forEach((f) => f());
    },
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
  };
}

const highlights = store<ReadonlySet<string>>(new Set());
const timers = new Map<string, ReturnType<typeof setTimeout>>();

export function useEngineUp(): boolean {
  const q = useHome();
  return !(q.isError && q.error instanceof ApiError && q.error.code === 'network');
}
export const useHighlight = (entityId: string): boolean =>
  useSyncExternalStore(highlights.subscribe, () => highlights.get().has(entityId));

export const highlight = (id: string): void => flash(id);

function flash(id: string) {
  clearTimeout(timers.get(id));
  highlights.set(new Set(highlights.get()).add(id));
  timers.set(
    id,
    setTimeout(() => {
      timers.delete(id);
      const next = new Set(highlights.get());
      next.delete(id);
      highlights.set(next);
    }, HIGHLIGHT_MS),
  );
}

const stack: string[] = [];
const recent: EventRow[] = [];
const waiters = new Set<() => void>();
let lastBatch: string | null = null;
const STACKABLE = new Set([
  'dates_changed',
  'status_changed',
  'updated',
  'review_accepted',
  'review_sent_back',
  'resume_noted',
  'log_added',
  'log_edited',
  'log_deleted',
  'todo_done',
  'todo_undone',
  'dependency_added',
  'dependency_removed',
  'attached',
  'detached',
  'archived',
  'restored',
  'created',
  'planned',
  'reordered',
]);
function stackable(e: EventRow): boolean {
  if (!STACKABLE.has(e.kind)) return false;
  if ((e.kind === 'updated' || e.kind === 'status_changed') && e.after && 'areas' in e.after) return false;
  if (e.kind === 'created' && !['project', 'milestone', 'task', 'todo'].includes(e.entity)) return false;
  return true;
}
export const undoStack = {
  push(e: EventRow): void {
    recent.push(e);
    if (recent.length > 200) recent.shift();
    waiters.forEach((f) => f());
    if (e.actor !== 'you' || !stackable(e)) return;
    if (e.batchId && e.batchId === lastBatch) return;
    lastBatch = e.batchId || null;
    stack.push(e.id);
    if (stack.length > 50) stack.shift();
  },
  pop: (): string | undefined => stack.pop(),
  clear(): void {
    stack.length = 0;
    recent.length = 0;
    lastBatch = null;
  },
  size: (): number => stack.length,
  take(match: (e: EventRow) => boolean): string | undefined {
    for (let i = recent.length - 1; i >= 0; i--) {
      const e = recent[i]!;
      if (!match(e)) continue;
      const at = stack.lastIndexOf(e.id);
      if (at >= 0) stack.splice(at, 1);
      recent.splice(i, 1);
      return e.id;
    }
    return undefined;
  },
  waitFor(match: (e: EventRow) => boolean, ms = 2000): Promise<string | undefined> {
    const now = undoStack.take(match);
    if (now || ms <= 0) return Promise.resolve(now);
    return new Promise((resolve) => {
      const done = (id: string | undefined) => {
        clearTimeout(timer);
        waiters.delete(check);
        resolve(id);
      };
      const check = () => {
        const id = undoStack.take(match);
        if (id) done(id);
      };
      const timer = setTimeout(() => done(undefined), ms);
      waiters.add(check);
    });
  },
};

export async function undoLast(): Promise<void> {
  const id = undoStack.pop();
  if (!id) return;
  lastBatch = null;
  try {
    await api('POST', `/api/events/${encodeURIComponent(id)}/revert`);
  } catch (e) {
    if (e instanceof ApiError) {
      if (e.code === 'network') stack.push(id);
      setErrorLine(e.code === 'invalid' && !e.message.includes('cycle') ? "Can't undo that" : errorLine(e));
    }
  }
}

export type LiveNotice = { key: string; title: string; body: string; path: string; sound?: boolean };
const noticeSubs = new Set<(n: LiveNotice) => void>();
export const noticeHub = {
  on(fn: (n: LiveNotice) => void): () => void {
    noticeSubs.add(fn);
    return () => void noticeSubs.delete(fn);
  },
  emit(n: LiveNotice): void {
    noticeSubs.forEach((f) => f(n));
  },
};

const BACKOFF = [1000, 2000, 5000];

export type LiveStatus = 'connecting' | 'open' | 'reconnecting' | 'waiting' | 'stopped';

const liveStatus = store<LiveStatus>('stopped');
export const getLiveStatus = (): LiveStatus => liveStatus.get();
export const useLiveStatus = (): LiveStatus => useSyncExternalStore(liveStatus.subscribe, liveStatus.get);

export function startLive(qc: QueryClient, opts: LiveOptions = {}): () => void {
  const { url = '/events', debounceMs = 150 } = opts;
  const ES = opts.EventSource ?? (globalThis.EventSource as unknown as ESCtor);
  let es: ESLike;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;
  const go = (next: LiveStatus) => {
    if (liveStatus.get() !== next) liveStatus.set(next);
  };
  liveStatus.set('connecting');

  function connect() {
    const cur = (es = new ES(url));
    cur.addEventListener('change', (m) => {
      try {
        const e = JSON.parse(m.data ?? '') as EventRow;
        if (e.actor !== 'you') flash(e.entityId);
        undoStack.push(e);
      } catch {
      }
      clearTimeout(timer);
      timer = setTimeout(() => void qc.invalidateQueries(), debounceMs);
    });
    cur.addEventListener('resync', () => {
      clearTimeout(timer);
      undoStack.clear();
      void qc.invalidateQueries();
    });
    cur.addEventListener('notice', (m) => {
      try {
        noticeHub.emit(JSON.parse(m.data ?? '') as LiveNotice);
      } catch {
      }
    });
    cur.addEventListener('ready', () => {
      if (liveStatus.get() === 'stopped') return;
      attempt = 0;
      if (liveStatus.get() !== 'connecting') void qc.invalidateQueries();
      go('open');
    });
    cur.addEventListener('error', () => {
      if (liveStatus.get() === 'stopped') return;
      void qc.invalidateQueries({ queryKey: ['home'] });
      if (cur.readyState !== 2) return go('reconnecting');
      cur.close();
      clearTimeout(retryTimer);
      go('waiting');
      retryTimer = setTimeout(() => {
        go('reconnecting');
        connect();
      }, BACKOFF[Math.min(attempt++, BACKOFF.length - 1)]);
    });
  }
  connect();

  return () => {
    go('stopped');
    clearTimeout(timer);
    clearTimeout(retryTimer);
    es.close();
  };
}
