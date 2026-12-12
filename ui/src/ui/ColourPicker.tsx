import { useRef, useState, type KeyboardEvent } from 'react';
import { PALETTE_GRID, type PaletteColour } from '../lib/palette';
import './colour-picker.css';
import { Popover } from './Popover';
import { Tooltip } from './Tooltip';

export interface ColourPickerProps {
  value: string;
  onChange: (hex: string) => void;
  label: string;
  caption?: string;
  buttonClassName?: string;
  highlighted?: boolean;
}

export function ColourPicker({ value, onChange, label, caption, buttonClassName, highlighted }: ColourPickerProps) {
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const cur = value.toLowerCase();
  const inGrid = PALETTE_GRID.some((row) => row.some((c) => c.hex.toLowerCase() === cur));
  const custom: PaletteColour | null = cur.startsWith('#') && !inGrid ? { name: 'Current colour', hex: value } : null;
  const rows: PaletteColour[][] = [...(custom ? [[custom]] : []), ...PALETTE_GRID];

  const pick = (hex: string) => {
    if (cur !== hex.toLowerCase()) onChange(hex);
    setOpen(false);
    btn.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent) => {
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
          className={buttonClassName ?? 'gp-cp__btn'}
          aria-label={label}
          data-custom={highlighted || undefined}
          style={{ ['--swatch' as string]: value }}
          onClick={() => setOpen((o) => !o)}
        />
      </Tooltip>
      <Popover open={open} onClose={() => setOpen(false)} anchor={btn} label={label} role="dialog" align="start" gap={6} nudge={-8} closeOnTab className="gp-cp">
        {caption && <div className="gp-cp__caption">{caption}</div>}
        <div ref={pop} className="gp-cp__grid" role="radiogroup" aria-label="Colour" onKeyDown={onKeyDown}>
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
      </Popover>
    </>
  );
}
