import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { arrange, type Slot } from '../lib/todoStages';

const SLOP = 4;
const NEW_BLOCK_GAP = 17;

interface RowBox {
  id: string;
  top: number;
  height: number;
  block: number;
}

interface Lift {
  id: string;
  from: Slot;
  to: Slot;
  dy: number;
  mode: 'pointer' | 'keyboard';
  rows: RowBox[];
  blocks: string[][];
  rowGap: number;
  blockGap: number;
  slots: Slot[];
}

export type DragPhase = 'idle' | 'pressed' | 'pointer' | 'keyboard';

export const dragPhase = (pressed: boolean, lift: { mode: 'pointer' | 'keyboard' } | null): DragPhase => (lift ? lift.mode : pressed ? 'pressed' : 'idle');

const same = (a: Slot, b: Slot) => a.block === b.block && a.index === b.index;

export function useRowDrag(opts: {
  listRef: React.RefObject<HTMLElement | null>;
  attr: string;
  label: (id: string) => string;
  onDrop: (drop: { id: string; to: Slot; blocks: string[][] }) => void;
  canDrop?: (id: string, to: Slot) => boolean;
  refusal?: (id: string) => string;
  disabled?: boolean;
}) {
  const [lift, setLift] = useState<Lift | null>(null);
  const [settling, setSettling] = useState(false);
  const [said, setSaid] = useState('');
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
  const settleFrame = useRef(0);
  const phase = (): DragPhase => dragPhase(press.current !== null, liftRef.current);

  const allowed = (l: Lift, to: Slot) => same(to, l.from) || (optsRef.current.canDrop?.(l.id, to) ?? true);

  const measure = (id: string, mode: Lift['mode'], dy: number): Lift | null => {
    const els = [...(optsRef.current.listRef.current?.querySelectorAll<HTMLElement>(`[data-${optsRef.current.attr}]`) ?? [])];
    const rows: RowBox[] = els.map((r) => {
      const b = r.getBoundingClientRect();
      return { id: r.dataset[optsRef.current.attr]!, top: b.top, height: b.height, block: Number(r.dataset.block ?? 0) };
    });
    const self = rows.find((r) => r.id === id);
    if (!self) return null;
    const blocks: string[][] = [];
    for (const r of rows) {
      while (blocks.length <= r.block) blocks.push([]);
      blocks[r.block]!.push(r.id);
    }
    let rowGap = 0;
    let blockGap = -1;
    for (let i = 1; i < rows.length; i++) {
      const gap = rows[i]!.top - (rows[i - 1]!.top + rows[i - 1]!.height);
      if (rows[i]!.block === rows[i - 1]!.block) rowGap = rowGap || gap;
      else if (blockGap < 0) blockGap = gap;
    }
    if (blockGap < 0) blockGap = NEW_BLOCK_GAP;
    const slots: Slot[] = [];
    blocks.forEach((ids, b) => {
      const n = ids.filter((x) => x !== id).length;
      for (let i = 0; i <= n; i++) slots.push({ block: b, index: i });
    });
    const last = blocks[blocks.length - 1]!;
    if (!(last.length === 1 && last[0] === id)) slots.push({ block: blocks.length, index: 0 });
    const from = { block: self.block, index: blocks[self.block]!.indexOf(id) };
    return { id, from, to: from, dy, mode, rows, blocks, rowGap, blockGap, slots };
  };

  const targetOf = (l: Lift, dy: number): Slot => {
    const self = l.rows.find((r) => r.id === l.id)!;
    const centre = self.top + self.height / 2 + dy;
    const spans = l.blocks.map((ids) => {
      const rs = l.rows.filter((r) => ids.includes(r.id));
      return rs.length ? { top: rs[0]!.top, bottom: rs[rs.length - 1]!.top + rs[rs.length - 1]!.height } : null;
    });
    const filled = spans.map((s, b) => ({ s, b })).filter((x): x is { s: { top: number; bottom: number }; b: number } => !!x.s);
    const lastBottom = filled[filled.length - 1]!.s.bottom;
    let block = filled[filled.length - 1]!.b;
    if (centre > lastBottom + SLOP && l.slots.some((s) => s.block === l.blocks.length)) block = l.blocks.length;
    else
      for (let i = 0; i < filled.length - 1; i++)
        if (centre <= (filled[i]!.s.bottom + filled[i + 1]!.s.top) / 2) {
          block = filled[i]!.b;
          break;
        }
    const others = l.rows.filter((r) => r.block === block && r.id !== l.id);
    return { block, index: others.filter((r) => r.top + r.height / 2 < centre).length };
  };

  const layoutOf = (l: Lift, to: Slot): { tops: Map<string, number>; starts: number[] } => {
    const height = new Map(l.rows.map((r) => [r.id, r.height]));
    const tops = new Map<string, number>();
    const starts: number[] = [];
    let y = l.rows[0]!.top;
    arrange(l.blocks, l.id, to, { keepEmpty: true }).forEach((ids, b) => {
      if (b > 0) y += l.blockGap - l.rowGap;
      starts.push(y);
      for (const id of ids) {
        tops.set(id, y);
        y += height.get(id)! + l.rowGap;
      }
    });
    return { tops, starts };
  };

  const startsOf = (l: Lift): number[] => {
    const out: number[] = [];
    let y = l.rows[0]!.top;
    l.blocks.forEach((ids, b) => {
      const first = l.rows.find((r) => r.block === b);
      if (first) y = first.top;
      out.push(y);
      const rs = l.rows.filter((r) => r.block === b);
      if (rs.length) y = rs[rs.length - 1]!.top + rs[rs.length - 1]!.height + l.blockGap;
    });
    out.push(y);
    return out;
  };

  const end = () => {
    detach.current?.();
    detach.current = null;
    press.current = null;
    setLift(null);
  };

  const position = (l: Lift, to: Slot) => {
    if (to.block === l.blocks.length) return 'a new block at the end';
    if (l.blocks.length === 1) return `position ${to.index + 1} of ${l.rows.length}`;
    return `step ${to.block + 1} of ${l.blocks.length}, position ${to.index + 1}`;
  };
  const refusal = (l: Lift) => optsRef.current.refusal?.(l.id) ?? `${optsRef.current.label(l.id)} can't go there.`;

  const drop = (l: Lift): boolean => {
    end();
    if (!allowed(l, l.to)) {
      setSaid(`${refusal(l)} ${optsRef.current.label(l.id)} stays where it was.`);
      return false;
    }
    setSettling(true);
    cancelAnimationFrame(settleFrame.current);
    settleFrame.current = requestAnimationFrame(() => setSettling(false));
    if (!same(l.to, l.from)) optsRef.current.onDrop({ id: l.id, to: l.to, blocks: l.blocks });
    setSaid(`Dropped ${optsRef.current.label(l.id)} at ${position(l, l.to)}.`);
    return true;
  };

  const cancel = (l: Lift) => {
    end();
    setSaid(`Reorder cancelled. ${optsRef.current.label(l.id)} is back at ${position(l, l.from)}.`);
  };

  useEffect(
    () => () => {
      detach.current?.();
      cancelAnimationFrame(settleFrame.current);
    },
    [],
  );

  const onPointerDown = (id: string) => (e: PointerEvent<HTMLElement>) => {
    if (optsRef.current.disabled || e.button !== 0 || phase() !== 'idle') return;
    const t = e.target as HTMLElement;
    const onGrip = !!t.closest('[data-drag-handle]');
    if (!onGrip && t.closest('button, input, textarea, select, a, [role="checkbox"], [role="menu"], [contenteditable="true"]')) return;
    e.preventDefault();
    press.current = { id, pointerId: e.pointerId, y0: e.clientY };
    const move = (ev: globalThis.PointerEvent) => {
      const p = press.current;
      if (!p || ev.pointerId !== p.pointerId) return;
      const dy = ev.clientY - p.y0;
      const l = liftRef.current;
      if (l?.mode === 'keyboard') return;
      if (!l) {
        if (Math.abs(dy) <= SLOP) return;
        const next = measure(p.id, 'pointer', dy);
        if (!next) return;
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
      if (l) drop(l);
      else end();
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
      if (phase() !== 'idle') return;
      const next = measure(id, 'keyboard', 0);
      if (!next) return;
      liftRef.current = next;
      setLift(next);
      const where = position(next, next.from);
      setSaid(`Picked up ${name}. ${where.charAt(0).toUpperCase()}${where.slice(1)}. Use the up and down arrow keys to move, Space to drop, Escape to cancel.`);
      return;
    }
    if (l.mode !== 'keyboard' || l.id !== id) return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const i = l.slots.findIndex((s) => same(s, l.to));
      const to = l.slots[Math.min(l.slots.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))]!;
      const next = { ...l, to };
      liftRef.current = next;
      setLift(next);
      setSaid(allowed(next, to) ? `${name}, ${position(l, to)}.` : `${name}, ${position(l, to)}. ${refusal(l)}`);
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      drop(l);
      setRefocus(id);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cancel(l);
    }
  };

  const layout = lift ? layoutOf(lift, lift.to) : null;
  const styleOf = (id: string): CSSProperties | undefined => {
    const l = lift;
    if (!l || !layout) return undefined;
    const r = l.rows.find((x) => x.id === id);
    if (!r) return undefined;
    if (id === l.id && l.mode === 'pointer') return { transform: `translateY(${l.dy}px)` };
    const d = layout.tops.get(id)! - r.top;
    return d ? { transform: `translateY(${d}px)` } : undefined;
  };
  const gapStyleOf = (b: number): CSSProperties | undefined => {
    const l = lift;
    if (!l || !layout || b < 1) return undefined;
    const now = startsOf(l)[b];
    const then = layout.starts[b];
    if (now === undefined || then === undefined) return undefined;
    const d = then - now;
    return d ? { transform: `translateY(${d}px)` } : undefined;
  };

  return {
    lifted: lift?.id ?? null,
    mode: lift?.mode ?? null,
    target: lift?.to ?? null,
    blocked: lift ? !allowed(lift, lift.to) : false,
    newBlock: lift ? lift.to.block === lift.blocks.length : false,
    settling,
    said,
    styleOf,
    gapStyleOf,
    onPointerDown,
    onHandleKeyDown,
    onHandleBlur: () => {
      const l = liftRef.current;
      if (l?.mode === 'keyboard') cancel(l);
    },
  };
}
