import { SEARCH_TYPES } from './search-all.js';
import { EXECUTOR, GameplanError, PRIORITY, type Executor, type Priority, type SearchQuery, type SearchSort, type SearchStatus, type SearchType } from './types.js';

const STATUSES: SearchStatus[] = ['open', 'review', 'done'];
const SORTS: SearchSort[] = ['relevance', 'due', 'start', 'updated', 'priority', 'name'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function isDate(s: string): boolean {
  if (!DATE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function list<T extends string>(p: URLSearchParams, name: string, allowed: readonly T[]): T[] | undefined {
  const raw = p.get(name);
  if (raw === null || raw.trim() === '') return undefined;
  const vals = raw.split(',').map((v) => v.trim()).filter(Boolean);
  for (const v of vals) if (!allowed.includes(v as T)) throw new GameplanError('invalid', `${name} must be any of ${allowed.join(', ')}`);
  return vals as T[];
}

function int(p: URLSearchParams, name: string): number | undefined {
  const raw = p.get(name);
  if (raw === null || raw === '') return undefined;
  if (!/^\d+$/.test(raw)) throw new GameplanError('invalid', `${name} must be a whole number`);
  return Number(raw);
}

export function parseWhen(raw: string): SearchQuery['when'] {
  if (raw === 'overdue' || raw === 'week' || raw === '2weeks') return raw;
  const m = /^(.+)\.\.(.+)$/.exec(raw);
  if (!m || !isDate(m[1]!) || !isDate(m[2]!) || m[1]! > m[2]!) throw new GameplanError('invalid', 'when must be overdue, week, 2weeks or YYYY-MM-DD..YYYY-MM-DD');
  return { from: m[1]!, to: m[2]! };
}

export function parseSearchParams(p: URLSearchParams): SearchQuery {
  const q: SearchQuery = { q: p.get('q') ?? '' };
  const type = p.get('type');
  if (type) {
    if (!SEARCH_TYPES.includes(type as SearchType)) throw new GameplanError('invalid', `type must be one of ${SEARCH_TYPES.join(', ')}`);
    q.types = [type as SearchType];
  }
  const inn = p.get('in');
  if (inn) q.projects = inn.split(',').map((s) => s.trim()).filter(Boolean);
  q.status = list(p, 'status', STATUSES);
  q.priority = list<Priority>(p, 'prio', PRIORITY);
  q.doneBy = list<Executor>(p, 'by', EXECUTOR);
  const when = p.get('when');
  if (when) q.when = parseWhen(when);
  const archived = p.get('archived');
  if (archived !== null && archived !== '' && archived !== '1' && archived !== '0') throw new GameplanError('invalid', 'archived must be 1');
  if (archived === '1') q.includeArchived = true;
  const sort = p.get('sort');
  if (sort) {
    if (!SORTS.includes(sort as SearchSort)) throw new GameplanError('invalid', `sort must be one of ${SORTS.join(', ')}`);
    q.sort = sort as SearchSort;
  }
  const group = p.get('group');
  if (group === '1') q.groupByType = true;
  q.limit = int(p, 'limit');
  q.offset = int(p, 'offset');
  for (const k of Object.keys(q) as (keyof SearchQuery)[]) if (q[k] === undefined) delete q[k];
  return q;
}
