export interface ThemeSettings {
  appearance: 'system' | 'light' | 'dark';
  accent: string;
  text_size?: 's' | 'm' | 'l';
  reduce_motion?: 'system' | 'on' | 'off';
  window_opacity?: number;
}

const DEFAULT_ACCENT = '#2F6BF0';
const HEX = /^#[0-9a-fA-F]{6}$/;

const media = (q: string): boolean => typeof window.matchMedia === 'function' && !!window.matchMedia(q)?.matches;

export function themeFrom(s: Partial<Record<keyof ThemeSettings, unknown>> | undefined): ThemeSettings {
  return {
    appearance: (s?.appearance as ThemeSettings['appearance']) ?? 'system',
    accent: (s?.accent as string) ?? DEFAULT_ACCENT,
    text_size: (s?.text_size as ThemeSettings['text_size']) ?? 'm',
    reduce_motion: (s?.reduce_motion as ThemeSettings['reduce_motion']) ?? 'system',
    window_opacity: (s?.window_opacity as number) ?? 60,
  };
}

export const windowOpacity = (s: ThemeSettings): number =>
  media('(prefers-reduced-transparency: reduce)') ? 1 : Math.max(30, Math.min(80, s.window_opacity ?? 60)) / 100;

export function applyTheme(settings: ThemeSettings, root: HTMLElement = document.documentElement): void {
  const dark = settings.appearance === 'system' ? media('(prefers-color-scheme: dark)') : settings.appearance === 'dark';
  root.setAttribute('data-theme', dark ? 'dark' : 'light');
  root.style.setProperty('--gp-accent', HEX.test(settings.accent) ? settings.accent : DEFAULT_ACCENT);

  const size = settings.text_size ?? 'm';
  if (size === 'm') delete root.dataset.textSize;
  else root.dataset.textSize = size;

  const motion = settings.reduce_motion ?? 'system';
  root.dataset.motion = motion === 'on' || (motion === 'system' && media('(prefers-reduced-motion: reduce)')) ? 'reduce' : 'full';

  root.style.setProperty('--gp-opacity', String(windowOpacity(settings)));
}

export const reducedMotion = (): boolean => document.documentElement.dataset.motion === 'reduce';
