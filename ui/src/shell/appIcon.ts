import { useEffect } from 'react';
import { useSettings } from '../api/hooks';
import { paths } from '../app/routes';
import { native } from './native';

export type AppIconKind = 'default' | 'dark' | 'accent';

const BARS = `<rect x="250" y="318" width="330" height="92" rx="46"/>
    <rect x="388" y="466" width="386" height="92" rx="46" fill-opacity="0.85"/>
    <rect x="310" y="614" width="250" height="92" rx="46" fill-opacity="0.7"/>`;

const icon = (plate: string, bars = '#fff') => `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs><filter id="sh" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#000" flood-opacity="0.28"/></filter></defs>
  <rect x="100" y="100" width="824" height="824" rx="185" fill="${plate}" filter="url(#sh)"/>
  <g fill="${bars}">
    ${BARS}
  </g>
</svg>`;

export const accentIconSvg = (accent: string): string => icon(accent);
export const darkIconSvg = (): string => icon('#1C1C1E');

async function render(svg: string): Promise<number[] | null> {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, 1024, 1024);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
  return blob ? Array.from(new Uint8Array(await blob.arrayBuffer())) : null;
}

export async function iconBytes(kind: AppIconKind, accent: string): Promise<number[] | null> {
  if (kind === 'default') return null;
  return render(kind === 'dark' ? darkIconSvg() : accentIconSvg(accent));
}

export function useAppIcon(): void {
  const inPopover = typeof location !== 'undefined' && location.pathname === paths.menubar;
  const s = useSettings().data;
  const kind = s?.app_icon as AppIconKind | undefined;
  const accent = kind === 'accent' ? s?.accent : undefined;
  useEffect(() => {
    if (!inPopover || !kind) return;
    let live = true;
    void iconBytes(kind, accent ?? '#2F6BF0')
      .then((png) => (live ? native.setAppIcon(png) : undefined))
      .catch((e) => console.warn('gameplan shell: app icon', e));
    return () => {
      live = false;
    };
  }, [inPopover, kind, accent]);
}
