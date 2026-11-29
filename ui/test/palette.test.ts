import { describe, expect, it } from 'vitest';
import { AUTO_ORDER, PALETTE_GRID } from '../src/lib/palette';

const lum = (hex: string) => {
  const ch = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
};

describe('palette', () => {
  it('is 3 rows by 13 columns of #RRGGBB', () => {
    expect(PALETTE_GRID).toHaveLength(3);
    for (const row of PALETTE_GRID) {
      expect(row).toHaveLength(13);
      for (const c of row) expect(c.hex).toMatch(/^#[0-9A-F]{6}$/);
    }
  });

  it('ends each row with White, Grey, Black', () => {
    expect(PALETTE_GRID[0]![12]).toEqual({ name: 'White', hex: '#FFFFFF' });
    expect(PALETTE_GRID[1]![12]).toEqual({ name: 'Grey', hex: '#8E8E93' });
    expect(PALETTE_GRID[2]![12]).toEqual({ name: 'Black', hex: '#1D1D1F' });
  });

  it('names the cells Light red, Red, Dark red', () => {
    expect([0, 1, 2].map((r) => PALETTE_GRID[r]![0]!.name)).toEqual(['Light red', 'Red', 'Dark red']);
  });

  it('every normal hue sits between its lighter and darker cell in luminance', () => {
    for (let c = 0; c < 12; c++) {
      const [l, n, d] = [0, 1, 2].map((r) => lum(PALETTE_GRID[r]![c]!.hex)) as [number, number, number];
      expect(n).toBeLessThan(l);
      expect(n).toBeGreaterThan(d);
    }
  });

  it('keeps the 8 auto-assign colours', () => {
    expect(AUTO_ORDER).toHaveLength(8);
    expect(AUTO_ORDER[0]!.hex).toBe('#6E7CF5');
  });
});
