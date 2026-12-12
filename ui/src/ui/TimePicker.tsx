import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';
import { Icon } from './Icon';
import { Popover } from './Popover';
import './time-picker.css';

const DAY = 24 * 60;
const PRESETS = [7 * 60, 8 * 60, 9 * 60, 12 * 60, 18 * 60, 21 * 60];
const SLOTS = Array.from({ length: DAY / 15 }, (_, i) => i * 15);

const pad = (n: number) => String(n).padStart(2, '0');
const wrap = (n: number, size: number) => ((n % size) + size) % size;

export function parseTime(v: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v);
  return m ? wrap(Number(m[1]) * 60 + Number(m[2]), DAY) : 9 * 60;
}

export const toHHMM = (min: number): string => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

export function formatTime(min: number, h12: boolean): string {
  const h = Math.floor(min / 60);
  const m = pad(min % 60);
  if (!h12) return `${pad(h)}:${m}`;
  return `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}

type Seg = 'h' | 'm' | 'p';

export function TimePicker({ label, value, onChange, h12 = false, disabled = false }: { label: string; value: string; onChange: (v: string) => void; h12?: boolean; disabled?: boolean }) {
  const [draft, setDraft] = useState(() => parseTime(value));
  const [open, setOpen] = useState(false);
  const typed = useRef<{ seg: Seg; first: number } | null>(null);
  const segs = { h: useRef<HTMLSpanElement>(null), m: useRef<HTMLSpanElement>(null), p: useRef<HTMLSpanElement>(null) };
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement | null>(null);
  const latest = useRef(draft);
  latest.current = draft;

  useEffect(() => setDraft(parseTime(value)), [value]);

  const h = Math.floor(draft / 60);
  const m = draft % 60;
  const pm = h >= 12;

  const commit = (min = latest.current) => {
    typed.current = null;
    if (toHHMM(min) !== value) onChange(toHHMM(min));
  };
  const set = (min: number) => {
    const next = wrap(min, DAY);
    latest.current = next;
    setDraft(next);
  };
  const order: Seg[] = h12 ? ['h', 'm', 'p'] : ['h', 'm'];
  const go = (seg: Seg, dir: 1 | -1) => {
    const i = order.indexOf(seg) + dir;
    if (i >= 0 && i < order.length) segs[order[i]!].current?.focus();
  };

  const onKey = (seg: Seg) => (e: KeyboardEvent) => {
    const k = e.key;
    const step = (n: number) => {
      e.preventDefault();
      typed.current = null;
      if (seg === 'h') set(wrap(h + n, 24) * 60 + m);
      else if (seg === 'm') set(h * 60 + wrap(m + n, 60));
      else set(draft + 12 * 60);
    };
    if (k === 'ArrowUp') return step(1);
    if (k === 'ArrowDown') return step(-1);
    if (k === 'PageUp') return step(seg === 'm' ? 15 : 1);
    if (k === 'PageDown') return step(seg === 'm' ? -15 : -1);
    if (k === 'ArrowLeft' || k === 'ArrowRight') {
      e.preventDefault();
      typed.current = null;
      return go(seg, k === 'ArrowLeft' ? -1 : 1);
    }
    if (k === 'Enter') {
      e.preventDefault();
      return commit();
    }
    if (k === 'Escape') {
      typed.current = null;
      return set(parseTime(value));
    }
    if (seg === 'p') {
      const c = k.toLowerCase();
      if (c === 'a' && pm) set(draft - 12 * 60);
      if (c === 'p' && !pm) set(draft + 12 * 60);
      return;
    }
    if (!/^\d$/.test(k)) return;
    e.preventDefault();
    const d = Number(k);
    const first = typed.current?.seg === seg ? typed.current.first : null;
    if (seg === 'h') {
      const toH = (v: number) => (h12 ? (v % 12) + (pm ? 12 : 0) : v);
      if (first === null) {
        set(toH(h12 ? Math.max(d, 1) : d) * 60 + m);
        if (d > (h12 ? 1 : 2)) {
          typed.current = null;
          go('h', 1);
        } else typed.current = { seg, first: d };
      } else {
        const v = first * 10 + d;
        set(toH(h12 ? Math.min(Math.max(v, 1), 12) : Math.min(v, 23)) * 60 + m);
        typed.current = null;
        go('h', 1);
      }
      return;
    }
    if (first === null) {
      set(h * 60 + d);
      if (d > 5) {
        typed.current = null;
        go('m', 1);
      } else typed.current = { seg, first: d };
    } else {
      set(h * 60 + first * 10 + d);
      typed.current = null;
      go('m', 1);
    }
  };

  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    commit();
  };

  const pick = (min: number) => {
    set(min);
    setOpen(false);
    commit(min);
    btn.current?.focus();
  };

  const centreSelected = (el: HTMLDivElement | null) => {
    list.current = el;
    const cur = el?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (el && cur) el.scrollTop = cur.offsetTop - el.clientHeight / 2 + cur.offsetHeight / 2;
  };

  const segProps = (seg: Seg, now: number, min: number, max: number, text: string) => ({
    ref: segs[seg],
    role: 'spinbutton',
    tabIndex: disabled ? -1 : 0,
    'aria-label': seg === 'h' ? 'Hours' : seg === 'm' ? 'Minutes' : 'AM/PM',
    'aria-valuenow': now,
    'aria-valuemin': min,
    'aria-valuemax': max,
    'aria-valuetext': text,
    'aria-disabled': disabled || undefined,
    className: 'gp-time__seg num',
    onKeyDown: disabled ? undefined : onKey(seg),
    onFocus: () => (typed.current = null),
  });

  const hourText = h12 ? String(h % 12 || 12) : pad(h);
  const offGrid = draft % 15 !== 0;
  return (
    <div className={`gp-time${disabled ? ' is-disabled' : ''}`} role="group" aria-label={label} onBlur={onBlur}>
      <span {...segProps('h', h12 ? h % 12 || 12 : h, h12 ? 1 : 0, h12 ? 12 : 23, h12 ? `${hourText} ${pm ? 'PM' : 'AM'}` : hourText)}>{hourText}</span>
      <span className="gp-time__sep" aria-hidden="true">
        :
      </span>
      <span {...segProps('m', m, 0, 59, pad(m))}>{pad(m)}</span>
      {h12 && <span {...segProps('p', pm ? 1 : 0, 0, 1, pm ? 'PM' : 'AM')}>{pm ? 'PM' : 'AM'}</span>}
      <button ref={btn} type="button" className="gp-time__open" aria-label={`Choose ${label}`} aria-haspopup="listbox" aria-expanded={open} disabled={disabled} onClick={() => setOpen((o) => !o)}>
        <Icon name="chevronDown" size={12} />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={btn} label={label} role="dialog" align="end" gap={6} className="gp-menu gp-time-pop">
        <div className="gp-time-pop__presets">
          {PRESETS.map((p) => (
            <button key={p} type="button" className={`gp-time-pop__chip num${p === draft ? ' is-on' : ''}`} onClick={() => pick(p)}>
              {formatTime(p, h12)}
            </button>
          ))}
        </div>
        <div ref={centreSelected} className="gp-time-pop__list" role="listbox" aria-label={label}>
          {offGrid && (
            <div role="option" aria-selected="true" className="gp-time-pop__item num" onClick={() => pick(draft)}>
              {`${formatTime(draft, h12)} (custom)`}
            </div>
          )}
          {SLOTS.map((s) => (
            <div key={s} role="option" aria-selected={s === draft} className="gp-time-pop__item num" onClick={() => pick(s)}>
              {formatTime(s, h12)}
            </div>
          ))}
        </div>
      </Popover>
    </div>
  );
}
