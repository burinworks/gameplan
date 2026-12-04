import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';

export const FIT_MAX = 5;
const FIT_DEFAULT = FIT_MAX;

export interface FitListProps<T> {
  title: string;
  items: T[];
  itemKey: (item: T) => string;
  renderItem: (item: T, open: () => void) => ReactNode;
  onOpen: (item: T) => void;
}

export function FitList<T>({ title, items, itemKey, renderItem, onOpen }: FitListProps<T>) {
  const box = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(FIT_DEFAULT);
  const [all, setAll] = useState(false);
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
