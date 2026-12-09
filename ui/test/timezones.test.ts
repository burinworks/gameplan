import { describe, expect, it } from 'vitest';
import { matchZone, zoneOptions } from '../src/lib/timezones';

const now = new Date('2026-12-09T12:00:00Z');
const zones = zoneOptions(now);
const jlm = zones.find((z) => z.id === 'Asia/Jerusalem')!;

describe('time zones', () => {
  it('lists IANA zones with city, region, country and offset', () => {
    expect(zones.length).toBeGreaterThan(100);
    expect(jlm).toMatchObject({ city: 'Jerusalem', region: 'Asia', country: 'Israel', offset: '+02:00' });
  });

  it('matchZone finds Jerusalem by "jeru", "Israel" and "+02"', () => {
    for (const q of ['jeru', 'Israel', 'israel', '+02', '+2', 'UTC+2', 'GMT+02:00', 'asia']) expect(matchZone(q, jlm), q).toBe(true);
    for (const q of ['berlin', '+03', '-02']) expect(matchZone(q, jlm), q).toBe(false);
  });

  it('half-hour offsets match their own form only', () => {
    const kol = zones.find((z) => z.offset === '+05:30')!;
    expect(matchZone('+05:30', kol)).toBe(true);
    expect(matchZone('+5', kol)).toBe(false);
  });
});
