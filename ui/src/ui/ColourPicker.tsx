import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { PALETTE_GRID, type PaletteColour } from '../lib/palette';
import './colour-picker.css';
import { useKeepInView } from './keepInView';
import { MOTION, skipNextExit, usePresence } from './motion';
import { Tooltip } from './Tooltip';

export interface ColourPickerProps {
  value: string;
  onChange: (hex: string) => void;
  label: string;
  caption?: string;
}

export function ColourPicker({ value, onChange, label, caption }: ColourPickerProps) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const presence = usePresence(open, MOTION.d1);
  useKeepInView(pop, open);
  const cur = value.toLowerCase();
  const inGrid = PALETTE_GRID.some((row) => row.some((c) => c.hex.toLowerCase() === cur));
  const custom: PaletteColour | null = cur.startsWith('#') && !inGrid ? { name: 'Current colour', hex: value } : null;
  const rows: PaletteColour[][] = [...(custom ? [[custom]] : []), ...PALETTE_GRID];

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
    const radios = pop.current?.querySelectorAll<HTMLElement>('[role="radio"]');
    (pop.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? radios?.[0])?.focus();
    const down = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!pop.current?.contains(t) && !btn.current?.contains(t)) setOpen(false);
    };
    const away = () => close(false, true);
    document.addEventListener('mousedown', down);
    window.addEventListener('resize', away);
    return () => {
      document.removeEventListener('mousedown', down);
      window.removeEventListener('resize', away);
    };
  }, [open]);

  const toggle = () => {
    if (open) return close();
    const r = btn.current!.getBoundingClientRect();
    setPos({ top: r.bottom + 6, left: r.left - 8 });
    setOpen(true);
  };

  const pick = (hex: string) => {
    if (cur !== hex.toLowerCase()) onChange(hex);
    close();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      return close(true, true);
    }
    if (e.key === 'Tab') return close(false, true);
    const el = document.activeElement as HTMLElement | null;
    const r = Number(el?.dataset.row);
    const c = Number(el?.dataset.col);
    if (!el || Number.isNaN(r) || Number.isNaN(c)) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      pick(rows[r]![c]!.hex);
      return;
    }
    const step: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    const d = step[e.key];
    if (!d) return;
    e.preventDefault();
    const nr = Math.min(rows.length - 1, Math.max(0, r + d[0]));
    const nc = Math.min(rows[nr]!.length - 1, Math.max(0, c + d[1]));
    pop.current?.querySelector<HTMLElement>(`[data-row="${nr}"][data-col="${nc}"]`)?.focus();
  };

  return (
    <>
      <Tooltip label="Change colour">
        <button
          ref={btn}
          type="button"
          className="gp-cp__btn"
          aria-label={label}
          aria-haspopup="dialog"
          aria-expanded={open}
          style={{ ['--swatch' as string]: value }}
          onClick={toggle}
        />
      </Tooltip>
      {presence.mounted &&
        pos &&
        createPortal(
          <div ref={pop} className="gp-cp" role="dialog" aria-label={label} style={{ top: pos.top, left: pos.left }} data-origin="top-left" data-state={presence.state} onKeyDown={onKeyDown}>
            {caption && <div className="gp-cp__caption">{caption}</div>}
            <div className="gp-cp__grid" role="radiogroup" aria-label="Colour">
              {rows.map((row, r) => (
                <div key={r} className="gp-cp__row" role="presentation">
                  {row.map((c, i) => (
                    <Tooltip key={c.hex + c.name} label={c.name}>
                      <button
                        type="button"
                        role="radio"
                        data-row={r}
                        data-col={i}
                        aria-checked={cur === c.hex.toLowerCase()}
                        aria-label={c.name}
                        className={c.hex === '#FFFFFF' ? 'gp-cp__swatch is-white' : 'gp-cp__swatch'}
                        style={{ ['--swatch' as string]: c.hex }}
                        onClick={() => pick(c.hex)}
                      />
                    </Tooltip>
                  ))}
                </div>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
