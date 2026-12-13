import { useEffect, useRef, useState } from 'react';
import { useLocation, useSearch as useUrlSearch } from 'wouter';
import { ApiError } from '../../api/client';
import { setErrorLine, useSearchResults } from '../../api/hooks';
import type { SearchHit, SearchResult } from '../../api/types';
import { parseSearchUrl, searchUrl, type SearchUrlState } from '../../app/routes';
import { useShortcut } from '../../app/shortcuts';
import { errorLine } from '../../lib/format';
import { recentSearches } from '../../lib/recentSearches';
import { hitUrl } from '../../search/QuickSearch';
import { clearFilters, hasFilters, SearchFilters, SearchTabs, SortMenu } from './SearchFilters';
import { ResultRow } from './ResultRow';
import './search-screen.css';

type Pages = { pages: SearchResult[] };

export function focusTopSearch(): void {
  document.querySelector<HTMLInputElement>('.gp-qs__input')?.focus();
}

export function SearchScreen() {
  const urlSearch = useUrlSearch();
  const [, navigate] = useLocation();
  const s = parseSearchUrl(urlSearch);
  const set = (p: Partial<SearchUrlState>, replace = false) => navigate(searchUrl({ ...s, ...p }), { replace });
  const q = useSearchResults(s);
  const last = useRef<Pages | undefined>(undefined);
  if (q.data && !q.isPlaceholderData) last.current = q.data;
  const data: Pages | undefined = q.data ?? last.current;
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!q.error) return;
    const e = q.error instanceof ApiError ? q.error : new ApiError('internal', (q.error as Error).message, 0);
    setErrorLine(errorLine(e));
  }, [q.error]);

  const first = data?.pages[0];
  const hits: SearchHit[] = data?.pages.flatMap((p) => p.hits) ?? [];
  const paneOpen = !!s.task;
  const compact = paneOpen;

  const open = (h: SearchHit) => {
    recentSearches.push(s.q);
    if (h.type === 'task') set({ task: h.id, taskIn: h.project, tab: undefined });
    else if (h.type === 'todo') set({ task: h.taskId, taskIn: h.project, tab: 'todos' });
    else if (h.type === 'attachment') set({ task: h.taskId, taskIn: h.project, tab: 'details' });
    else navigate(hitUrl(h));
  };

  const rowKey = (h: SearchHit) => `${h.type}:${h.id}`;
  const keyed = hits.map(rowKey).join('|');
  const active = activeKey === null ? -1 : hits.findIndex((h) => rowKey(h) === activeKey);
  const setActive = (i: number) => setActiveKey(hits[i] ? rowKey(hits[i]!) : null);
  useEffect(() => {
    if (!s.task) return;
    const i = hits.findIndex((h) => (h.type === 'task' ? h.id : h.taskId) === s.task);
    if (i >= 0 && active < 0) setActive(i);
  }, [s.task, keyed]);

  const idle = () => {
    const a = document.activeElement;
    const free = !a || a === document.body || !!a.closest?.('.gp-results__grid');
    return free && !!hits.length && document.querySelector('.gp-results__menu') === null;
  };
  const move = (d: number) => {
    const next = active < 0 ? (d > 0 ? 0 : hits.length - 1) : Math.min(hits.length - 1, Math.max(0, active + d));
    setActive(next);
    document.getElementById(`gp-results-${next}`)?.scrollIntoView?.({ block: 'nearest' });
  };
  useShortcut('arrowdown', () => move(1), { when: idle });
  useShortcut('arrowup', () => move(-1), { when: idle });
  useShortcut('enter', () => hits[active] && open(hits[active]!), { when: () => idle() && active >= 0 });

  const body = () => {
    if (!s.q.trim()) {
      const recent = recentSearches.list();
      return (
        <div className="gp-results__empty">
          <p className="gp-results__emptytitle">Search your projects</p>
          {recent.length > 0 && (
            <div className="gp-results__recent">
              {recent.map((r) => (
                <button key={r} type="button" className="gp-results__recentbtn" onClick={() => set({ q: r })} dir="auto">
                  {r}
                </button>
              ))}
            </div>
          )}
        </div>
      );
    }
    if (!first) return null;
    if (hits.length === 0) {
      if (!hasFilters(s)) {
        return (
          <div className="gp-results__empty">
            <p className="gp-results__emptytitle" dir="auto">{`No results for “${s.q}”`}</p>
            {!s.archived && first.archivedCount > 0 && (
              <button type="button" className="gp-results__link" onClick={() => set({ archived: true })}>
                {`Show ${first.archivedCount} in archived projects`}
              </button>
            )}
          </div>
        );
      }
      return (
        <div className="gp-results__empty">
          <p className="gp-results__emptytitle">No results with these filters</p>
          <div className="gp-results__recent">
            <button type="button" className="gp-results__link" onClick={() => navigate(searchUrl(clearFilters(s)))}>
              Clear filters
            </button>
            {!s.archived && first.archivedCount > 0 && (
              <button type="button" className="gp-results__link" onClick={() => set({ archived: true })}>
                {`Show ${first.archivedCount} in archived projects`}
              </button>
            )}
          </div>
        </div>
      );
    }
    return (
      <div className={`gp-results__grid${compact ? ' is-compact' : ''}`} role="grid" aria-label="Results" aria-rowcount={first.total} ref={list}>
        <div role="row" className="gp-results__row gp-results__row--head">
          <span role="columnheader">Name</span>
          <span role="columnheader">Status</span>
          {!compact && (
            <>
              <span role="columnheader">Dates</span>
              <span role="columnheader">Done by</span>
              <span role="columnheader">Prio</span>
            </>
          )}
        </div>
        {hits.map((h, i) => (
          <ResultRow
            key={rowKey(h)}
            id={`gp-results-${i}`}
            hit={h}
            term={s.q}
            compact={compact}
            selected={i === active || (!!s.task && (h.type === 'task' ? h.id : h.type === 'todo' || h.type === 'attachment' ? h.taskId : undefined) === s.task && active < 0)}
            onOpen={() => {
              setActive(i);
              open(h);
            }}
          />
        ))}
        {q.hasNextPage && (
          <button type="button" className="gp-results__more" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
            Show more
          </button>
        )}
      </div>
    );
  };

  return (
    <section className="gp-results" aria-label="Search results">
      <header className="gp-results__head">
        <h1 className="gp-results__h" dir="auto">
          {s.q.trim() ? `“${s.q}”` : 'Search'}
          {first && s.q.trim() && <span className="gp-results__total num">{first.total}</span>}
        </h1>
        {s.q.trim() && <SortMenu s={s} onChange={(p) => set(p)} />}
      </header>
      {s.q.trim() && (
        <>
          <SearchTabs s={s} counts={first?.counts} onChange={(t) => set({ type: t })} />
          <SearchFilters s={s} onChange={(p) => set(p)} />
        </>
      )}
      <div className="gp-results__body">{body()}</div>
    </section>
  );
}
