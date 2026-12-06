import { describe, expect, it } from 'vitest';
import { fmtStamp, resolvePrefs, systemDatePattern } from '../src/lib/format';

const now = new Date(2026, 10, 27, 15, 30);
const at = (d: number, h: number, m: number, mon = 10, y = 2026) => new Date(y, mon, d, h, m).toISOString();

describe('fmtStamp', () => {
  it('now under 2 minutes, then minutes ago under an hour', () => {
    expect(fmtStamp(at(27, 15, 29), now)).toBe('now');
    expect(fmtStamp(new Date(now.getTime() - 119_000).toISOString(), now)).toBe('now');
    expect(fmtStamp(at(27, 15, 28), now)).toBe('2 minutes ago');
    expect(fmtStamp(at(27, 14, 31), now)).toBe('59 minutes ago');
  });

  it('today and yesterday with the time', () => {
    expect(fmtStamp(at(27, 14, 30), now)).toBe('today 14:30');
    expect(fmtStamp(at(27, 0, 5), now)).toBe('today 00:05');
    expect(fmtStamp(at(26, 23, 59), now)).toBe('yesterday 23:59');
  });

  it('older items show date and time', () => {
    expect(fmtStamp(at(25, 9, 7), now)).toBe('25/11/2026 09:07');
    expect(fmtStamp(at(31, 18, 0, 11, 2025), now)).toBe('31/12/2025 18:00');
  });

  it('follows the date and time format settings', () => {
    expect(fmtStamp(at(25, 9, 7), now, { dateFormat: 'MM/DD/YYYY', timeFormat: '12h' })).toBe('11/25/2026 9:07 AM');
    expect(fmtStamp(at(25, 21, 7), now, { dateFormat: 'YYYY-MM-DD', timeFormat: '24h' })).toBe('2026-11-25 21:07');
    expect(fmtStamp(at(27, 0, 5), now, { timeFormat: '12h' })).toBe('today 12:05 AM');
    expect(fmtStamp(at(25, 12, 0), now, { dateFormat: 'DD.MM.YYYY', timeFormat: '12h' })).toBe('25.11.2026 12:00 PM');
  });

  it('system resolves from the OS locale; missing settings fall back to the defaults', () => {
    expect(resolvePrefs(undefined, undefined)).toEqual({ dateFormat: 'DD/MM/YYYY', timeFormat: '24h' });
    const sys = resolvePrefs('system', 'system');
    expect(sys.dateFormat).toBe(systemDatePattern());
    expect(sys.dateFormat).toMatch(/DD|MM|YYYY/);
    expect(['24h', '12h']).toContain(sys.timeFormat);
  });
});
