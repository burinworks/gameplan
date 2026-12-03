import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';

/** Home is a summary: a list never shows more than this many rows, however tall the window. */
export const FIT_MAX = 5;
/** Without layout (tests, first paint) a list shows this many. */
const FIT_DEFAULT = FIT_MAX;

export interface FitListProps<T> {
  /** The sheet's title for "See all". */
  title: string;
  items: T[];
  itemKey: (item: T) => string;
  /** One row; call `open` when it is picked. */
  renderItem: (item: T, open: () => void) => ReactNode;
  /** Opens an item (on Home: the task on its project's timeline). */
  onOpen: (item: T) => void;
}

/**
 * A Home list that never makes the page scroll: it shows as many rows as fit the space its panel gets (at most
 * FIT_MAX) and, when some don't fit, a "See all N" banner that opens every item in a sheet.
 */
export function FitList<T>({ title, items, itemKey, renderItem, onOpen }: FitListProps<T>) {
  const box = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(FIT_DEFAULT);
  const [all, setAll] = useState(false);
  // Row height, remembered: with only the banner showing there is no row left to measure.
  const rowH = useRef(0);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const avail = el.clientHeight;
      const row = el.querySelector<HTMLElement>('.home-fit__row')?.offsetHeight || rowH.current;
      if (!avail || !row) return;
      rowH.current = row;
      const banner = el.querySelector<HTMLElement>('.home-fit__more')?.offsetHeight || 28;
      const n = items.length * row <= avail ? items.length : Math.floor((avail - banner) / row);
      // Too tight for a row and the banner together: show just the banner rather than cut anything off.
      setFit(Math.max(0, Math.min(FIT_MAX, n)));
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, [items.length]);

  const shown = items.slice(0, fit);
  const more = items.length > shown.length;
  return (
    <div className="home-fit" ref={box}>
      {shown.map((it) => (
        <div key={itemKey(it)} className="home-fit__row">
          {renderItem(it, () => onOpen(it))}
        </div>
      ))}
      {more && (
        <button type="button" className="home-fit__more" onClick={() => setAll(true)}>
          {`See all ${items.length}`}
        </button>
      )}
      {all && (
        <Sheet title={title} onClose={() => setAll(false)} footer={<Button variant="secondary" label="Done" onClick={() => setAll(false)} />}>
          <div className="home-fit__all">
            {items.map((it) => (
              <div key={itemKey(it)} className="home-fit__row">
                {renderItem(it, () => {
                  setAll(false);
                  onOpen(it);
                })}
              </div>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  );
}
