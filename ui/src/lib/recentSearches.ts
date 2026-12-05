const KEY = 'gp.recentSearches';
const MAX = 4;

function read(): string[] {
  try {
    const raw = localStorage.getItem(KEY);
    const v: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, MAX) : [];
  } catch {
    return [];
  }
}

export const recentSearches = {
  list(): string[] {
    return read();
  },
  push(q: string): void {
    const t = q.trim();
    if (!t) return;
    try {
      const next = [t, ...read().filter((x) => x !== t)].slice(0, MAX);
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      return;
    }
  },
};
