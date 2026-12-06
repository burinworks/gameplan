import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import { useKeepInView } from './keepInView';
import { MOTION, skipNextExit, usePresence } from './motion';

export interface MenuItem {
  label: string;
  onSelect?: () => void;
  href?: string;
  danger?: boolean;
  checked?: boolean;
  leading?: ReactNode;
}

export interface MenuProps {
  trigger: ReactNode;
  label: string;
  items: MenuItem[];
  align?: 'start' | 'end';
  triggerClassName?: string;
  matchWidth?: boolean;
}

export function Menu({ trigger, label, items, align = 'end', triggerClassName, matchWidth }: MenuProps) {
  const [pos, setPos] = useState<{ top: number; left?: number; right?: number; minWidth?: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const presence = usePresence(open, MOTION.d1);
  useKeepInView(list, open);

  const close = (refocus = true, instant = false) => {
    if (instant) {
      if (open) skipNextExit();
      else presence.end();
    }
    setOpen(false);
    if (refocus) btn.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const items = list.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]');
    (list.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? items?.[0])?.focus();
    const down = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!list.current?.contains(t) && !btn.current?.contains(t)) setOpen(false);
    };
    document.addEventListener('mousedown', down);
    return () => document.removeEventListener('mousedown', down);
  }, [open]);

  const place = () => {
    const b = btn.current;
    if (!b) return;
    const r = b.getBoundingClientRect();
    const minWidth = matchWidth ? r.width : undefined;
    const vw = document.documentElement.clientWidth || window.innerWidth;
    setPos(align === 'start' ? { top: r.bottom + 4, left: r.left, minWidth } : { top: r.bottom + 4, right: vw - r.right, minWidth });
  };

  useEffect(() => {
    if (!open) return;
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  const toggle = () => {
    if (open) return close();
    place();
    setOpen(true);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const els = [...(list.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])];
    const i = els.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') {
      e.stopPropagation();
      e.preventDefault();
      close(true, true);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const d = e.key === 'ArrowDown' ? 1 : -1;
      els[(i + d + els.length) % els.length]?.focus();
    } else if (e.key === 'Tab') close(false, true);
  };

  return (
    <>
      <button ref={btn} type="button" className={triggerClassName ?? 'gp-btn gp-btn--icon'} aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={toggle}>
        {trigger}
      </button>
      {presence.mounted &&
        pos &&
        createPortal(
          <div
            ref={list}
            className="gp-menu"
            role="menu"
            aria-label={label}
            style={{ top: pos.top, left: pos.left, right: pos.right, minWidth: pos.minWidth }}
            data-align={align}
            data-origin={align === 'start' ? 'top-left' : 'top-right'}
            data-state={presence.state}
            onKeyDown={onKeyDown}
          >
            {items.map((it) =>
              it.href ? (
                <a key={it.label} role="menuitem" className="gp-menu__item" href={it.href} target="_blank" rel="noopener noreferrer" tabIndex={-1} onClick={() => close(false)}>
                  {it.label}
                </a>
              ) : (
                <button
                  key={it.label}
                  type="button"
                  role={it.checked === undefined ? 'menuitem' : 'menuitemradio'}
                  aria-checked={it.checked}
                  tabIndex={-1}
                  className={`gp-menu__item${it.danger ? ' is-danger' : ''}`}
                  onClick={() => {
                    close(false);
                    it.onSelect?.();
                  }}
                >
                  {it.leading}
                  <span className="gp-menu__label">{it.label}</span>
                  {it.checked && <Icon name="check" size={14} />}
                </button>
              ),
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
