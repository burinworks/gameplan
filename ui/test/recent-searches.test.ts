import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recentSearches } from '../src/lib/recentSearches';

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('recentSearches', () => {
  it('keeps the newest 4, deduped, newest first', () => {
    for (const q of ['a', 'b', 'c', 'b', 'd', 'e']) recentSearches.push(q);
    expect(recentSearches.list()).toEqual(['e', 'd', 'b', 'c']);
  });

  it('ignores blank queries and trims', () => {
    recentSearches.push('   ');
    recentSearches.push('  npm ');
    expect(recentSearches.list()).toEqual(['npm']);
  });

  it('never throws when storage is blocked or holds junk', () => {
    localStorage.setItem('gp.recentSearches', '{not json');
    expect(recentSearches.list()).toEqual([]);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => recentSearches.push('x')).not.toThrow();
    expect(recentSearches.list()).toEqual([]);
  });
});
