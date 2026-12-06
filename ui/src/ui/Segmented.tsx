import { useCallback, useLayoutEffect, useRef, type KeyboardEvent } from 'react';

export interface SegmentedProps<T extends string> {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}

export function Segmented<T extends string>({ options, value, onChange, label }: SegmentedProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const group = useRef<HTMLDivElement | null>(null);
  const at = options.findIndex((o) => o.value === value);

  const atRef = useRef(at);
  atRef.current = at;

  const place = useCallback(() => {
    const el = group.current;
    const opt = refs.current[atRef.current];
    if (!el) return;
    if (!opt) {
      el.style.removeProperty('--pill-w');
      return;
    }
    el.style.setProperty('--pill-x', `${opt.offsetLeft}px`);
    el.style.setProperty('--pill-w', `${opt.offsetWidth}px`);
  }, []);

  useLayoutEffect(place, [at, place]);

  useLayoutEffect(() => {
    const el = group.current;
    if (!el) return;
    const raf = requestAnimationFrame(() => {
      el.dataset.ready = 'true';
    });
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    ro?.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, [place]);

  const move = (e: KeyboardEvent, i: number) => {
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const next = (i + dir + options.length) % options.length;
    onChange(options[next]!.value);
    refs.current[next]?.focus();
  };
  return (
    <div ref={group} className="gp-seg" role="radiogroup" aria-label={label}>
      <span className="gp-seg__pill" aria-hidden="true" />
      {options.map((o, i) => (
        <button
          key={o.value}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={i === (at < 0 ? 0 : at) ? 0 : -1}
          className="gp-seg__opt"
          onClick={() => onChange(o.value)}
          onKeyDown={(e) => move(e, i)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
