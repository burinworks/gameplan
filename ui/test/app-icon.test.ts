import { describe, expect, it } from 'vitest';
import { accentIconSvg, darkIconSvg, iconBytes } from '../src/shell/appIcon';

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

  it('default icon sends null', async () => {
    expect(await iconBytes('default', '#2F6BF0')).toBeNull();
  });
});
