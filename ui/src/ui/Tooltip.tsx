import { cloneElement, useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { MOTION, skipNextExit, usePresence } from './motion';

const GAP = 6;
const EDGE = 8;

let openCount = 0;
let lastHiddenAt = Number.NEGATIVE_INFINITY;

export type TipPhase = 'idle' | 'waiting' | 'open';

type ChildProps = {
  onPointerEnter?: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerLeave?: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerDown?: (e: ReactPointerEvent<HTMLElement>) => void;
  'aria-describedby'?: string;
};

export function Tooltip({ label, children }: { label: string; children: ReactElement<ChildProps> }) {
  const [open, setOpen] = useState(false);
  const [instant, setInstant] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; above: boolean } | null>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const phase = useRef<TipPhase>('idle');
  const presence = usePresence(open, MOTION.d1);
  const id = useId();

  const place = () => {
    const el = anchor.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const above = r.bottom + GAP + 32 > window.innerHeight - EDGE && r.top - GAP - 32 >= EDGE;
    setPos({ top: above ? r.top - GAP : r.bottom + GAP, left: r.left + r.width / 2, above });
  };

  const show = (now: boolean) => {
    place();
    setInstant(now);
    setOpen(true);
    if (phase.current !== 'open') openCount += 1;
    phase.current = 'open';
  };

  const hide = (skip = false) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const was = phase.current;
    phase.current = 'idle';
    if (was !== 'open') return;
    openCount -= 1;
    lastHiddenAt = Date.now();
    if (skip) skipNextExit();
    setOpen(false);
  };

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (phase.current === 'open') {
        openCount -= 1;
        lastHiddenAt = Date.now();
      }
    },
    [],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide(true);
    };
    const away = () => hide();
    const strayed = (e: PointerEvent) => {
      const el = anchor.current;
      if (!el || !el.isConnected || !(e.target instanceof Node) || !el.contains(e.target)) hide();
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointermove', strayed, true);
    window.addEventListener('scroll', away, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointermove', strayed, true);
      window.removeEventListener('scroll', away, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (open) place();
  }, [label]);

  const child = cloneElement(children, {
    'aria-describedby': open && label ? id : children.props['aria-describedby'],
    onPointerEnter: (e: ReactPointerEvent<HTMLElement>) => {
      children.props.onPointerEnter?.(e);
      if (e.pointerType === 'touch') return;
      anchor.current = e.currentTarget;
      if (timer.current) clearTimeout(timer.current);
      if (openCount > 0 || Date.now() - lastHiddenAt < MOTION.tipGrace) show(true);
      else {
        phase.current = 'waiting';
        timer.current = setTimeout(() => show(false), MOTION.tipDelay);
      }
    },
    onPointerLeave: (e: ReactPointerEvent<HTMLElement>) => {
      children.props.onPointerLeave?.(e);
      hide();
    },
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      children.props.onPointerDown?.(e);
      hide();
    },
  });

  return (
    <>
      {child}
      {presence.mounted &&
        pos &&
        label &&
        createPortal(
          <div
            id={id}
            role="tooltip"
            className="gp-tooltip"
            style={{ top: pos.top, left: pos.left }}
            data-side={pos.above ? 'above' : 'below'}
            data-state={presence.state}
            data-instant={instant && presence.state === 'open' ? '' : undefined}
          >
            {label}
          </div>,
          document.body,
        )}
    </>
  );
}
