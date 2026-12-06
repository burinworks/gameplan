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

export function layoutRect(el: HTMLElement): { left: number; right: number; top: number; bottom: number } {
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const m = /^matrix\(([^,]+), [^,]+, [^,]+, ([^,]+),/.exec(cs.transform);
  const sx = m ? parseFloat(m[1]!) : 1;
  const sy = m ? parseFloat(m[2]!) : 1;
  if (!sx || !sy || (sx === 1 && sy === 1)) return r;
  const [ox = 0, oy = 0] = cs.transformOrigin.split(' ').map(parseFloat);
  const w = r.width / sx;
  const h = r.height / sy;
  const px = (v: number) => Math.round(v * 100) / 100;
  const left = px(r.left - ox * (1 - sx));
  const top = px(r.top - oy * (1 - sy));
  return { left, top, right: px(left + w), bottom: px(top + h) };
}

export function keepInView(el: HTMLElement): void {
  el.style.translate = '';
  const { dx, dy } = fitOffset(layoutRect(el), document.documentElement.clientWidth || window.innerWidth, window.innerHeight);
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
