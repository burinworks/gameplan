import { isTauri, native } from '../shell/native';

export const UI_SCALES = [85, 90, 100, 110, 125, 140, 160, 180] as const;

export function nextScale(current: number, dir: 1 | -1): number {
  if (dir > 0) return UI_SCALES.find((s) => s > current) ?? UI_SCALES[UI_SCALES.length - 1]!;
  return [...UI_SCALES].reverse().find((s) => s < current) ?? UI_SCALES[0];
}

export function scaleIndex(scale: number): number {
  let best = 0;
  UI_SCALES.forEach((s, i) => {
    if (Math.abs(s - scale) < Math.abs(UI_SCALES[best]! - scale)) best = i;
  });
  return best;
}

export const canZoom = (): boolean => isTauri();

export function applyUiZoom(scale: number): void {
  void native.setUiZoom(scale / 100);
}
