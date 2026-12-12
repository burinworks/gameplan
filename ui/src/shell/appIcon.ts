import { useEffect } from 'react';
import { useSettings } from '../api/hooks';
import { plainSvg, STYLED } from './appIconArt';
import { native } from './native';

export const APP_ICON_KINDS = ['default', 'dark', 'accent', 'glass', 'paper', 'sunset', 'aurora', 'neon', 'pixel', 'clay', 'blueprint', 'playbook', 'spectrum'] as const;
export type AppIconKind = (typeof APP_ICON_KINDS)[number];

export const accentIconSvg = (accent: string): string => plainSvg(accent);
export const darkIconSvg = (): string => plainSvg('#1C1C1E');

export function iconSvg(kind: Exclude<AppIconKind, 'default'>, accent: string): string {
  if (kind === 'dark') return darkIconSvg();
  if (kind === 'accent') return accentIconSvg(accent);
  return STYLED[kind]();
}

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
  return render(iconSvg(kind, accent));
}

export function useAppIcon(): void {
  const s = useSettings().data;
  const kind = s?.app_icon as AppIconKind | undefined;
  const accent = kind === 'accent' ? s?.accent : undefined;
  useEffect(() => {
    if (!kind) return;
    let live = true;
    void iconBytes(kind, accent ?? '#2F6BF0')
      .then((png) => (live ? native.setAppIcon(png) : undefined))
      .catch((e) => console.warn('gameplan shell: app icon', e));
    return () => {
      live = false;
    };
  }, [kind, accent]);
}
