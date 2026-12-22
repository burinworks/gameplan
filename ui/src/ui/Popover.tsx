import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useKeepInView } from './keepInView';
import { MOTION, skipNextExit, usePresence } from './motion';
import { hostFrame, usePortalHost } from './portal';

const EDGE = 8;
const ITEMS = '[role^="menuitem"]';

export interface PopoverProps {
  open: boolean;
  onClose: () => void;
  anchor: RefObject<HTMLElement | null>;
  label: string;
  role?: 'menu' | 'dialog';
  align?: 'start' | 'end';
  matchWidth?: boolean;
  gap?: number;
  nudge?: number;
  focus?: string;
  closeOnTab?: boolean;
  ownsAnchor?: boolean;
  onKeyDown?: (e: KeyboardEvent) => void;
  className?: string;
  children: ReactNode;
}

interface Pos {
  top: number;
  left?: number;
  right?: number;
  minWidth?: number;
  up: boolean;
}

function firstFocus(el: HTMLElement, focus?: string): HTMLElement {
  return (focus ? el.querySelector<HTMLElement>(focus) : null) ?? el.querySelector<HTMLElement>('input') ?? el.querySelector<HTMLElement>('[aria-checked="true"]') ?? el.querySelector<HTMLElement>(ITEMS) ?? el;
}

export function Popover({
  open,
  onClose,
  anchor,
  label,
  role = 'menu',
  align = 'end',
  matchWidth,
  gap = 4,
  nudge = 0,
  focus,
  closeOnTab = role === 'menu',
  ownsAnchor = true,
  onKeyDown: onKey,
  className = 'gp-menu',
  children,
}: PopoverProps) {
  const box = useRef<HTMLDivElement>(null);
  const inside = useRef(false);
  const presence = usePresence(open, MOTION.d1);
  const [pos, setPos] = useState<Pos | null>(null);
  const placed = pos !== null;
  const close = useRef(onClose);
  close.current = onClose;
  useKeepInView(box, open);
  const host = usePortalHost();

  const place = useCallback(() => {
    const a = anchor.current;
    if (!a) return;
    const f = hostFrame(host);
    const raw = a.getBoundingClientRect();
    const at = (v: number, origin: number) => (v - origin) / f.scale;
    const r = { left: at(raw.left, f.left), right: at(raw.right, f.left), top: at(raw.top, f.top), bottom: at(raw.bottom, f.top), width: raw.width / f.scale };
    const vw = f.width;
    const h = box.current?.offsetHeight ?? 0;
    const w = Math.max(box.current?.offsetWidth ?? 0, matchWidth ? r.width : 0);
    const fit = (x: number) => (w ? Math.max(EDGE, Math.min(x, vw - EDGE - w)) : x);
    const below = r.bottom + gap;
    const up = h > 0 && below + h > f.height - EDGE && r.top - gap - h >= EDGE;
    const top = up ? r.top - gap - h : below;
    const minWidth = matchWidth ? r.width : undefined;
    const next: Pos = align === 'start' ? { top, left: fit(r.left + nudge), minWidth, up } : { top, right: fit(vw - r.right - nudge), minWidth, up };
    setPos((p) => (p && p.top === next.top && p.left === next.left && p.right === next.right && p.minWidth === next.minWidth ? p : next));
  }, [anchor, align, matchWidth, gap, nudge, host]);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, placed, place]);

  useEffect(() => {
    const a = anchor.current;
    if (!a || !ownsAnchor) return;
    a.setAttribute('aria-haspopup', role);
    a.setAttribute('aria-expanded', String(open));
  }, [anchor, role, open, ownsAnchor]);

  useEffect(() => {
    if (!open) return;
    inside.current = false;
    const down = (e: MouseEvent) => {
      const t = e.target as Node;
      const within = inside.current;
      inside.current = false;
      if (!within && !box.current?.contains(t) && !anchor.current?.contains(t)) close.current();
    };
    document.addEventListener('mousedown', down);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      document.removeEventListener('mousedown', down);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, place, anchor]);

  useEffect(() => {
    const el = box.current;
    if (!open || !el) return;
    const settle = () => {
      const active = document.activeElement;
      if (active && active !== el && el.contains(active)) return;
      firstFocus(el, focus).focus();
    };
    settle();
    if (role !== 'menu') return;
    const late = () => {
      const active = document.activeElement;
      if (!active || active === el || active === document.body) settle();
    };
    const mo = new MutationObserver(late);
    mo.observe(el, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [open, placed]);

  const shut = (refocus: boolean) => {
    if (open) {
      skipNextExit();
      close.current();
    } else presence.end();
    if (refocus) anchor.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    onKey?.(e);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      shut(true);
      return;
    }
    if (e.key === 'Tab') {
      if (closeOnTab) shut(false);
      return;
    }
    if (role !== 'menu' || e.defaultPrevented || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    const el = box.current;
    if (!el) return;
    const items = [...el.querySelectorAll<HTMLElement>(ITEMS)];
    const input = el.querySelector<HTMLElement>('input');
    const i = items.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    if (e.key === 'ArrowDown') items[i < 0 ? 0 : (i + 1) % items.length]?.focus();
    else if (i <= 0 && input) input.focus();
    else items[(i - 1 + items.length) % items.length]?.focus();
  };

  if (!presence.mounted || !pos) return null;
  return createPortal(
    <div
      ref={box}
      className={className}
      role={role}
      aria-label={label}
      tabIndex={-1}
      style={{ top: pos.top, left: pos.left, right: pos.right, minWidth: pos.minWidth }}
      data-align={align}
      data-origin={`${pos.up ? 'bottom' : 'top'}-${align === 'start' ? 'left' : 'right'}`}
      data-state={presence.state}
      inert={presence.state === 'closing' || undefined}
      onKeyDown={onKeyDown}
      onMouseDownCapture={() => void (inside.current = true)}
    >
      {children}
    </div>,
    host,
  );
}
