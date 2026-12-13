import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { dragDates } from '../lib/timeline';
import { MOTION } from '../ui/motion';

export type Dates = { start: string; end: string };
type Mode = 'move' | 'start' | 'end';

const EDGE_PX = 6;

export const edgeZone = (barW: number): number => Math.min(EDGE_PX, Math.floor(barW / 4));
const MOVE_THRESHOLD_PX = 3;

export interface DragBarInfo {
  start: string;
  end: string;
  draggable: boolean;
}

export interface UseBarDragOpts {
  dayW: number;
  find: (id: string) => DragBarInfo | undefined;
  onPreview: (id: string, dates: Dates | null) => void;
  onCommit: (id: string, dates: Dates) => void;
  onOpen?: (id: string) => void;
  onLink?: (fromId: string, toId: string) => void;
  origin: () => { left: number; top: number };
}

export interface LinkDrag {
  fromId: string;
  target: string | null;
  x: number;
  y: number;
}

interface BarGesture {
  kind: 'armed' | 'dragging';
  id: string;
  mode: Mode;
  startX: number;
  orig: Dates;
  last: Dates | null;
  stop: () => void;
}

export type Gesture = { kind: 'idle' } | BarGesture | { kind: 'linking'; fromId: string; stop: () => void };

const IDLE: Gesture = { kind: 'idle' };

export const swallowsEscape = (g: Gesture): boolean => g.kind === 'dragging' || g.kind === 'linking';

const barIdAt = (t: EventTarget | null): string | null => {
  const node = t instanceof Element ? t.closest('[data-bar]') : null;
  return node?.getAttribute('data-bar') ?? null;
};

export function useBarDrag(opts: UseBarDragOpts) {
  const o = useRef(opts);
  o.current = opts;
  const gesture = useRef<Gesture>(IDLE);
  const suppressClick = useRef(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [settleId, setSettleId] = useState<string | null>(null);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (settleTimer.current) clearTimeout(settleTimer.current);
    },
    [],
  );
  const settle = (id: string) => {
    if (settleTimer.current) clearTimeout(settleTimer.current);
    setSettleId(id);
    settleTimer.current = setTimeout(() => {
      settleTimer.current = null;
      setSettleId(null);
    }, MOTION.d2);
  };
  const [link, setLink] = useState<LinkDrag | null>(null);

  useEffect(
    () => () => {
      const g = gesture.current;
      if (g.kind !== 'idle') g.stop();
    },
    [],
  );

  const escape = (cancel: () => void) => (ev: globalThis.KeyboardEvent) => {
    if (ev.key !== 'Escape') return;
    if (swallowsEscape(gesture.current)) {
      ev.preventDefault();
      ev.stopPropagation();
    }
    cancel();
  };

  const swallowClick = () => {
    suppressClick.current = true;
    setTimeout(() => {
      suppressClick.current = false;
    }, 0);
  };

  const barPointerDown = useCallback((e: ReactPointerEvent<HTMLElement>, id: string, width: number) => {
    if (e.button !== 0 || gesture.current.kind !== 'idle') return;
    const info = o.current.find(id);
    if (!info?.draggable) return;
    const local = e.clientX - e.currentTarget.getBoundingClientRect().left;
    const edge = edgeZone(width);
    const mode: Mode = local < edge ? 'start' : local > width - edge ? 'end' : 'move';
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key, true);
      gesture.current = IDLE;
      setDragId(null);
    };
    const a: BarGesture = { kind: 'armed', id, mode, startX: e.clientX, orig: { start: info.start, end: info.end }, last: null, stop };
    gesture.current = a;

    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - a.startX;
      if (a.kind === 'armed' && Math.abs(dx) < MOVE_THRESHOLD_PX) return;
      if (a.kind === 'armed') setDragId(id);
      a.kind = 'dragging';
      a.last = dragDates(a.mode, a.orig, dx, o.current.dayW);
      o.current.onPreview(id, a.last);
    };
    const up = () => {
      const last = a.last;
      const moved = a.kind === 'dragging';
      stop();
      if (!moved) return;
      swallowClick();
      settle(id);
      if (last && (last.start !== a.orig.start || last.end !== a.orig.end)) o.current.onCommit(id, last);
      else o.current.onPreview(id, null);
    };
    const cancel = () => {
      const moved = a.kind === 'dragging';
      stop();
      if (moved) swallowClick();
      o.current.onPreview(id, null);
    };
    const key = escape(cancel);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, true);
  }, []);

  const barKeyDown = useCallback((e: KeyboardEvent<HTMLElement>, id: string) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      o.current.onOpen?.(id);
      return;
    }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const info = o.current.find(id);
    if (!info?.draggable) return;
    e.preventDefault();
    const { dayW } = o.current;
    const dx = (e.key === 'ArrowRight' ? 1 : -1) * dayW;
    const next = dragDates(e.shiftKey ? 'end' : 'move', { start: info.start, end: info.end }, dx, dayW);
    if (next.start === info.start && next.end === info.end) return;
    o.current.onPreview(id, next);
    o.current.onCommit(id, next);
  }, []);

  const barClick = useCallback((id: string) => {
    if (suppressClick.current) return;
    o.current.onOpen?.(id);
  }, []);

  const handlePointerDown = useCallback((e: ReactPointerEvent<HTMLElement>, fromId: string) => {
    if (e.button !== 0 || gesture.current.kind !== 'idle') return;
    e.preventDefault();
    e.stopPropagation();
    const at = (ev: PointerEvent): LinkDrag => {
      const org = o.current.origin();
      return { fromId, target: barIdAt(ev.target), x: ev.clientX - org.left, y: ev.clientY - org.top };
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('keydown', key, true);
      gesture.current = IDLE;
      setLink(null);
    };
    const move = (ev: PointerEvent) => setLink(at(ev));
    const up = (ev: PointerEvent) => {
      const to = barIdAt(ev.target);
      stop();
      swallowClick();
      if (to && to !== fromId) o.current.onLink?.(fromId, to);
    };
    const key = escape(stop);
    gesture.current = { kind: 'linking', fromId, stop };
    setLink(at(e.nativeEvent));
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('keydown', key, true);
  }, []);

  return { dragId, settleId, link, barPointerDown, barKeyDown, barClick, handlePointerDown };
}
