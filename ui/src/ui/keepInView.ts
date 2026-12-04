import { useLayoutEffect, type RefObject } from 'react';

export const VIEW_MARGIN = 8;

export function fitOffset(r: { left: number; right: number; top: number; bottom: number }, vw: number, vh: number, m = VIEW_MARGIN): { dx: number; dy: number } {
  let dx = 0;
  let dy = 0;
  if (r.right > vw - m) dx = vw - m - r.right;
  if (r.left + dx < m) dx = m - r.left;
  if (r.bottom > vh - m) dy = vh - m - r.bottom;
  if (r.top + dy < m) dy = m - r.top;
  return { dx, dy };
}

export function keepInView(el: HTMLElement): void {
  el.style.translate = '';
  const { dx, dy } = fitOffset(el.getBoundingClientRect(), document.documentElement.clientWidth || window.innerWidth, window.innerHeight);
  el.style.translate = dx || dy ? `${dx}px ${dy}px` : '';
}

export function useKeepInView(ref: RefObject<HTMLElement | null>, active = true): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!active || !el) return;
    const fit = () => keepInView(el);
    fit();
    window.addEventListener('resize', fit);
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    ro?.observe(el);
    return () => {
      window.removeEventListener('resize', fit);
      ro?.disconnect();
    };
  });
}
