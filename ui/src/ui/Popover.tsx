import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useKeepInView } from './keepInView';
import { MOTION, skipNextExit, usePresence } from './motion';

const GAP = 4;
const ITEMS = '[role^="menuitem"]';

export interface PopoverProps {
  open: boolean;
  onClose: () => void;
  anchor: RefObject<HTMLElement | null>;
  label: string;
  role?: 'menu' | 'dialog';
  align?: 'start' | 'end';
  matchWidth?: boolean;
  className?: string;
  children: ReactNode;
}

interface Pos {
  top: number;
  left?: number;
  right?: number;
  minWidth?: number;
}

function firstFocus(el: HTMLElement): HTMLElement {
  return el.querySelector<HTMLElement>('input') ?? el.querySelector<HTMLElement>('[aria-checked="true"]') ?? el.querySelector<HTMLElement>(ITEMS) ?? el;
}

export function Popover({ open, onClose, anchor, label, role = 'menu', align = 'end', matchWidth, className = 'gp-menu', children }: PopoverProps) {
  const box = useRef<HTMLDivElement>(null);
  const presence = usePresence(open, MOTION.d1);
  const [pos, setPos] = useState<Pos | null>(null);
  const placed = pos !== null;
  const close = useRef(onClose);
  close.current = onClose;
  useKeepInView(box, open);

  const place = useCallback(() => {
    const a = anchor.current;
    if (!a) return;
    const r = a.getBoundingClientRect();
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const minWidth = matchWidth ? r.width : undefined;
    setPos(align === 'start' ? { top: r.bottom + GAP, left: r.left, minWidth } : { top: r.bottom + GAP, right: vw - r.right, minWidth });
  }, [anchor, align, matchWidth]);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    const a = anchor.current;
    if (!a) return;
    a.setAttribute('aria-haspopup', role);
    a.setAttribute('aria-expanded', String(open));
  }, [anchor, role, open]);

  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!box.current?.contains(t) && !anchor.current?.contains(t)) close.current();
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
      firstFocus(el).focus();
    };
    settle();
    const mo = new MutationObserver(settle);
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
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      shut(true);
      return;
    }
    if (e.key === 'Tab') {
      shut(false);
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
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
      data-origin={align === 'start' ? 'top-left' : 'top-right'}
      data-state={presence.state}
      inert={presence.state === 'closing' || undefined}
      onKeyDown={onKeyDown}
    >
      {children}
    </div>,
    document.body,
  );
}
