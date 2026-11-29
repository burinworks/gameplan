import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';

/** A pointer press turns into a drag after this many pixels of vertical travel (so clicks stay clicks). */
const SLOP = 4;

interface Rect {
  top: number;
  height: number;
}

interface Lift {
  id: string;
  from: number;
  to: number;
  /** Pointer mode: how far the row follows the pointer. Keyboard mode: computed from `to`. */
  dy: number;
  mode: 'pointer' | 'keyboard';
  rects: Rect[];
  ids: string[];
}

/** Moves the item at `from` to `to`. */
export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x!);
  return next;
}

/**
 * Pointer and keyboard drag-to-reorder for a vertical list whose rows carry `data-<attr>="<id>"`.
 * The lifted row follows the pointer (or steps with ↑/↓); the others slide out of its way with CSS
 * transforms, so nothing re-renders in a new order until the drop. `onDrop(ids)` gets the new order of
 * the draggable rows only. Esc cancels. Announcements go to `said` for an aria-live region.
 */
export function useRowDrag(opts: { listRef: React.RefObject<HTMLElement | null>; attr: string; label: (id: string) => string; onDrop: (ids: string[]) => void; disabled?: boolean }) {
  const [lift, setLift] = useState<Lift | null>(null);
  const [settling, setSettling] = useState(false);
  const [said, setSaid] = useState('');
  // After a keyboard drop the row lands in a new DOM slot; its handle keeps the focus.
  const [refocus, setRefocus] = useState<string | null>(null);
  useEffect(() => {
    if (!refocus) return;
    const h = optsRef.current.listRef.current?.querySelector<HTMLElement>(`[data-${optsRef.current.attr}="${refocus}"] [data-drag-handle]`);
    if (h && document.activeElement !== h) h.focus();
    setRefocus(null);
  }, [refocus]);
  const liftRef = useRef(lift);
  liftRef.current = lift;
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const press = useRef<{ id: string; pointerId: number; y0: number } | null>(null);
  const detach = useRef<(() => void) | null>(null);

  const measure = (): { ids: string[]; rects: Rect[] } => {
    const rows = [...(optsRef.current.listRef.current?.querySelectorAll<HTMLElement>(`[data-${optsRef.current.attr}]`) ?? [])];
    return {
      ids: rows.map((r) => r.dataset[optsRef.current.attr]!),
      rects: rows.map((r) => {
        const b = r.getBoundingClientRect();
        return { top: b.top, height: b.height };
      }),
    };
  };

  /** Space between the lifted row's slot and its neighbour's: how far the others slide. */
  const step = (l: Lift): number => {
    const r = l.rects;
    const gap = r.length > 1 ? r[1]!.top - (r[0]!.top + r[0]!.height) : 0;
    return r[l.from]!.height + gap;
  };

  const targetOf = (l: Lift, dy: number): number => {
    const r = l.rects;
    const centre = r[l.from]!.top + r[l.from]!.height / 2 + dy;
    let to = l.from;
    for (let i = l.from + 1; i < r.length; i++) if (centre > r[i]!.top + r[i]!.height / 2) to = i;
    for (let i = l.from - 1; i >= 0; i--) if (centre < r[i]!.top + r[i]!.height / 2) to = i;
    return to;
  };

  /** Where the lifted row sits when it is in slot `to` (keyboard mode). */
  const offsetOf = (l: Lift, to: number): number => {
    const r = l.rects;
    if (to > l.from) return r[to]!.top + r[to]!.height - (r[l.from]!.top + r[l.from]!.height);
    if (to < l.from) return r[to]!.top - r[l.from]!.top;
    return 0;
  };

  const end = () => {
    detach.current?.();
    detach.current = null;
    press.current = null;
    setLift(null);
  };

  const position = (l: Lift, to: number) => `position ${to + 1} of ${l.ids.length}`;

  const drop = (l: Lift) => {
    end();
    // Rows land in their new DOM order with no transform at the same frame; no slide back.
    setSettling(true);
    requestAnimationFrame(() => setSettling(false));
    if (l.to !== l.from) optsRef.current.onDrop(moved(l.ids, l.from, l.to));
    return l;
  };

  const cancel = (l: Lift) => {
    end();
    setSaid(`Reorder cancelled. ${optsRef.current.label(l.id)} is back at ${position(l, l.from)}.`);
  };

  useEffect(() => () => detach.current?.(), []);

  const onPointerDown = (id: string) => (e: PointerEvent<HTMLElement>) => {
    if (optsRef.current.disabled || e.button !== 0 || liftRef.current) return;
    const t = e.target as HTMLElement;
    const onGrip = !!t.closest('[data-drag-handle]');
    if (!onGrip && t.closest('button, input, textarea, select, a, [role="checkbox"], [role="menu"], [contenteditable="true"]')) return;
    e.preventDefault(); // no text selection while dragging; focus stays where it is
    press.current = { id, pointerId: e.pointerId, y0: e.clientY };
    const move = (ev: globalThis.PointerEvent) => {
      const p = press.current;
      if (!p || ev.pointerId !== p.pointerId) return;
      const dy = ev.clientY - p.y0;
      const l = liftRef.current;
      if (!l) {
        if (Math.abs(dy) <= SLOP) return;
        const { ids, rects } = measure();
        const from = ids.indexOf(p.id);
        if (from < 0) return;
        const next: Lift = { id: p.id, from, to: from, dy, mode: 'pointer', rects, ids };
        next.to = targetOf(next, dy);
        liftRef.current = next;
        setLift(next);
        return;
      }
      ev.preventDefault();
      const next = { ...l, dy, to: targetOf(l, dy) };
      liftRef.current = next;
      setLift(next);
    };
    const up = (ev: globalThis.PointerEvent) => {
      const p = press.current;
      if (!p || ev.pointerId !== p.pointerId) return;
      const l = liftRef.current;
      if (l) {
        drop(l);
        setSaid(`Dropped ${optsRef.current.label(l.id)} at ${position(l, l.to)}.`);
      } else end();
    };
    const lost = (ev: globalThis.PointerEvent) => {
      if (press.current && ev.pointerId === press.current.pointerId) {
        const l = liftRef.current;
        if (l) cancel(l);
        else end();
      }
    };
    const key = (ev: globalThis.KeyboardEvent) => {
      if (ev.key !== 'Escape' || !liftRef.current) return;
      ev.preventDefault();
      ev.stopPropagation();
      cancel(liftRef.current);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', lost);
    window.addEventListener('keydown', key, true);
    detach.current = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', lost);
      window.removeEventListener('keydown', key, true);
    };
  };

  const onHandleKeyDown = (id: string) => (e: KeyboardEvent<HTMLElement>) => {
    if (optsRef.current.disabled) return;
    const l = liftRef.current;
    const name = optsRef.current.label(id);
    if (!l) {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      e.preventDefault();
      const { ids, rects } = measure();
      const from = ids.indexOf(id);
      if (from < 0) return;
      const next: Lift = { id, from, to: from, dy: 0, mode: 'keyboard', rects, ids };
      liftRef.current = next;
      setLift(next);
      setSaid(`Picked up ${name}. Position ${from + 1} of ${ids.length}. Use the up and down arrow keys to move, Space to drop, Escape to cancel.`);
      return;
    }
    if (l.mode !== 'keyboard' || l.id !== id) return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const to = Math.min(l.ids.length - 1, Math.max(0, l.to + (e.key === 'ArrowDown' ? 1 : -1)));
      const next = { ...l, to, dy: offsetOf(l, to) };
      liftRef.current = next;
      setLift(next);
      setSaid(`${name}, ${position(l, to)}.`);
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      drop(l);
      setRefocus(id);
      setSaid(`Dropped ${name} at ${position(l, l.to)}.`);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cancel(l);
    }
  };

  /** Inline style for a row: the lifted one follows; the ones between its slot and its target slide. */
  const styleOf = (id: string): CSSProperties | undefined => {
    const l = lift;
    if (!l) return undefined;
    const i = l.ids.indexOf(id);
    if (i < 0) return undefined;
    if (i === l.from) return { transform: `translateY(${l.dy}px)` };
    if (l.to > l.from && i > l.from && i <= l.to) return { transform: `translateY(${-step(l)}px)` };
    if (l.to < l.from && i < l.from && i >= l.to) return { transform: `translateY(${step(l)}px)` };
    return undefined;
  };

  return {
    lifted: lift?.id ?? null,
    mode: lift?.mode ?? null,
    settling,
    said,
    styleOf,
    onPointerDown,
    onHandleKeyDown,
    onHandleBlur: () => {
      const l = liftRef.current;
      if (l?.mode === 'keyboard') cancel(l);
    },
  };
}
