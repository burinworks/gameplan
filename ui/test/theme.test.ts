import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyTheme } from '../src/theme';

function mockMedia(dark: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('dark') ? dark : false, media: q, addEventListener() {}, removeEventListener() {} }));
}

afterEach(() => vi.unstubAllGlobals());

describe('applyTheme', () => {
  it('sets dark theme and accent', () => {
    const root = document.createElement('div');
    applyTheme({ appearance: 'dark', accent: '#3FA796' }, root);
    expect(root.getAttribute('data-theme')).toBe('dark');
    expect(root.style.getPropertyValue('--gp-accent')).toBe('#3FA796');
  });
  it('resolves system via matchMedia', () => {
    const root = document.createElement('div');
    mockMedia(true);
    applyTheme({ appearance: 'system', accent: '#2F6BF0' }, root);
    expect(root.getAttribute('data-theme')).toBe('dark');
    mockMedia(false);
    applyTheme({ appearance: 'system', accent: '#2F6BF0' }, root);
    expect(root.getAttribute('data-theme')).toBe('light');
  });
  it('falls back to the default accent when invalid', () => {
    const root = document.createElement('div');
    applyTheme({ appearance: 'light', accent: 'red' }, root);
    expect(root.style.getPropertyValue('--gp-accent')).toBe('#2F6BF0');
  });

  it('applyTheme sets text size, motion and glass', () => {
    const el = document.createElement('div');
    mockMedia(false);
    applyTheme({ appearance: 'light', accent: '#5B5BD6', text_size: 'l', reduce_motion: 'on', window_opacity: 35 }, el);
    expect(el.dataset).toMatchObject({ theme: 'light', textSize: 'l', motion: 'reduce' });
    expect(el.style.getPropertyValue('--gp-opacity')).toBe('0.35');
    applyTheme({ appearance: 'light', accent: '#5B5BD6', text_size: 'm', reduce_motion: 'off', window_opacity: 95 }, el);
    expect(el.dataset.textSize).toBeUndefined();
    expect(el.style.getPropertyValue('--gp-opacity')).toBe('0.8');
    expect(el.dataset.motion).toBe('full');
  });

  it('reduce_motion system follows prefers-reduced-motion', () => {
    const el = document.createElement('div');
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduced-motion'), media: q }));
    applyTheme({ appearance: 'light', accent: '#2F6BF0', reduce_motion: 'system' }, el);
    expect(el.dataset.motion).toBe('reduce');
  });

  it('macOS Reduce transparency makes the window fully solid', () => {
    const el = document.createElement('div');
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduced-transparency'), media: q }));
    applyTheme({ appearance: 'light', accent: '#2F6BF0', window_opacity: 30 }, el);
    expect(el.style.getPropertyValue('--gp-opacity')).toBe('1');
  });
});

