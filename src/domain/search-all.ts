import type { DatabaseSync } from 'node:sqlite';
import { addDays, weekday } from '../clock.js';
import { bucket, relevance, scoreOf, searchRows, toHit, TYPE_RANK, type SearchRow } from './search.js';
import { GameplanError, type SearchQuery, type SearchResult, type SearchType } from './types.js';

export const SEARCH_TYPES: SearchType[] = ['task', 'milestone', 'todo', 'project', 'attachment', 'inbox'];
export const MAX_SEARCH_LIMIT = 200;
const PRIO_RANK: Record<string, number> = { p1: 0, p2: 1, p3: 2 };

function weekEnd(today: string, weekStart: 'mon' | 'sun'): string {
  const wd = weekday(today);
  const start = addDays(today, weekStart === 'sun' ? -((wd + 1) % 7) : -wd);
  return addDays(start, 6);
}

function span(r: SearchRow): { from: string; to: string } | null {
  const from = r.start ?? r.due ?? r.end;
  const to = r.type === 'milestone' ? (r.due ?? r.start) : (r.end ?? r.start);
  return from && to ? { from, to } : null;
}

function matchesWhen(r: SearchRow, when: NonNullable<SearchQuery['when']>, today: string, weekStart: 'mon' | 'sun'): boolean {
  const s = span(r);
  if (!s) return false;
  if (when === 'overdue') return s.to < today && bucket(r) !== 'done';
  const range = when === 'week' ? { from: today, to: weekEnd(today, weekStart) } : when === '2weeks' ? { from: today, to: addDays(today, 13) } : when;
  return s.from <= range.to && s.to >= range.from;
}

function sortKey(r: SearchRow, sort: 'due' | 'start' | 'updated'): string | null {
  if (sort === 'updated') return r.updated;
  if (r.type === 'project' || r.type === 'inbox') return null;
  if (r.type === 'milestone') return sort === 'due' ? r.due : r.start;
  return sort === 'due' ? r.end : r.start;
}

function nullsLast<T>(a: T | null, b: T | null, cmp: (x: T, y: T) => number): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  return cmp(a, b);
}

export function searchAll(db: DatabaseSync, query: SearchQuery, today: string, weekStart: 'mon' | 'sun'): SearchResult {
  const limit = query.limit ?? 50;
  const offset = query.offset ?? 0;
  if (!Number.isInteger(limit) || limit < 0 || limit > MAX_SEARCH_LIMIT) throw new GameplanError('invalid', `limit must be 0–${MAX_SEARCH_LIMIT}`);
  if (!Number.isInteger(offset) || offset < 0) throw new GameplanError('invalid', 'offset must be 0 or more');
  const counts = Object.fromEntries([...SEARCH_TYPES, 'all'].map((t) => [t, 0])) as SearchResult['counts'];
  const term = (query.q ?? '').trim();
  if (!term) return { hits: [], total: 0, counts, archivedCount: 0 };

  const taskOnly = !!(query.priority?.length || query.doneBy?.length || query.when);
  const projects = query.projects?.length ? new Set(query.projects) : null;
  const status = query.status?.length ? new Set(query.status) : null;
  const priority = query.priority?.length ? new Set<string>(query.priority) : null;
  const doneBy = query.doneBy?.length ? new Set<string>(query.doneBy) : null;
  const types = query.types?.length ? new Set(query.types) : null;

  const kept: { r: SearchRow; score: number }[] = [];
  let archivedCount = 0;
  for (const r of searchRows(db, term)) {
    if (projects && !projects.has(r.slug)) continue;
    if (status && !status.has(bucket(r))) continue;
    if (taskOnly && (r.type === 'project' || r.type === 'inbox')) continue;
    if ((priority || doneBy) && r.type === 'milestone') continue;
    if (priority && !priority.has(r.priority ?? '')) continue;
    if (doneBy && !doneBy.has(r.executor ?? '')) continue;
    if (query.when && !matchesWhen(r, query.when, today, weekStart)) continue;
    if (r.parch && !query.includeArchived) {
      if (!types || types.has(r.type)) archivedCount++;
      continue;
    }
    counts[r.type]++;
    counts.all++;
    if (types && !types.has(r.type)) continue;
    kept.push({ r, score: scoreOf(r, term) });
  }

  const sort = query.sort ?? 'relevance';
  const cmp = (a: { r: SearchRow; score: number }, b: { r: SearchRow; score: number }): number => {
    if (sort === 'name') return a.r.title.localeCompare(b.r.title) || relevance(a, b);
    if (sort === 'priority') return nullsLast(PRIO_RANK[a.r.priority ?? ''] ?? null, PRIO_RANK[b.r.priority ?? ''] ?? null, (x, y) => x - y) || relevance(a, b);
    if (sort === 'relevance') return relevance(a, b);
    const dir = sort === 'updated' ? -1 : 1;
    return nullsLast(sortKey(a.r, sort), sortKey(b.r, sort), (x, y) => dir * x.localeCompare(y)) || relevance(a, b);
  };
  kept.sort((a, b) => (query.groupByType ? TYPE_RANK[a.r.type] - TYPE_RANK[b.r.type] : 0) || cmp(a, b));

  return {
    hits: kept.slice(offset, offset + limit).map((k) => toHit(k.r, k.score)),
    total: kept.length,
    counts,
    archivedCount,
  };
}
