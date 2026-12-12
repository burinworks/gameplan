import { describe, expect, it } from 'vitest';
import { accentIconSvg, APP_ICON_KINDS, darkIconSvg, iconBytes, iconSvg } from '../src/shell/appIcon';

describe('app icon', () => {
  it('accentIconSvg fills with the accent', () => {
    expect(accentIconSvg('#E5484D')).toContain('fill="#E5484D"');
    expect(accentIconSvg('#E5484D')).not.toContain('url(#bg)');
  });

  it('darkIconSvg uses a dark plate with the same bars', () => {
    const svg = darkIconSvg();
    expect(svg).toContain('#1C1C1E');
    expect((svg.match(/rx="46"/g) ?? []).length).toBe(3);
  });

  it('offers 13 icons: the 3 existing ones and 10 new styles', () => {
    expect(APP_ICON_KINDS).toEqual(['default', 'dark', 'accent', 'glass', 'paper', 'sunset', 'aurora', 'neon', 'pixel', 'clay', 'blueprint', 'playbook', 'spectrum']);
  });

  it.each([
    ['glass', '#64D2FF'],
    ['paper', '#FFF8E7'],
    ['sunset', '#FF5F6D'],
    ['aurora', '#0B1026'],
    ['neon', '#FF2E97'],
    ['pixel', '#06D6A0'],
    ['clay', '#FFD6E0'],
    ['blueprint', '#1E4E8C'],
    ['playbook', '#2F5D46'],
    ['spectrum', '#E40303'],
  ] as const)('%s is a full 1024px icon in its own colours', (kind, colour) => {
    const svg = iconSvg(kind, '#2F6BF0');
    expect(svg).toMatch(/^<svg [^>]*width="1024" height="1024"/);
    expect(svg).toContain(colour);
    expect(new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('parsererror')).toBeNull();
  });

  it('every icon id is unique within its svg', () => {
    for (const k of APP_ICON_KINDS) {
      if (k === 'default') continue;
      const ids = [...iconSvg(k, '#2F6BF0').matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('default icon sends null', async () => {
    expect(await iconBytes('default', '#2F6BF0')).toBeNull();
  });
});
