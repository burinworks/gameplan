import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useLocation, useSearch as useUrlSearch } from 'wouter';
import { useSearch, useSearchTotal } from '../api/hooks';
import type { SearchHit, SearchType } from '../api/types';
import { parseSearchUrl, paths, searchUrl } from '../app/routes';
import { recentSearches } from '../lib/recentSearches';
import { Icon } from '../ui/Icon';
import { Match, StatusPill, TypeIcon } from './hitParts';
import './quick-search.css';
import { useKeepInView } from '../ui/keepInView';

export const QUICK_DEBOUNCE_MS = 120;
export const URL_DEBOUNCE_MS = 250;
export const TOOLTIP_MS = 500;

export const GROUPS: { type: SearchType; label: string }[] = [
  { type: 'task', label: 'Tasks' },
  { type: 'milestone', label: 'Milestones' },
  { type: 'todo', label: 'To-dos' },
  { type: 'project', label: 'Projects' },
  { type: 'attachment', label: 'Links' },
  { type: 'inbox', label: 'Inbox' },
];

const openers = new Set<() => void>();
export function openTopSearch(): void {
  openers.forEach((f) => f());
}

export function hitUrl(hit: SearchHit): string {
  switch (hit.type) {
    case 'task':
      return paths.task(hit.project, hit.id);
    case 'milestone':
      return paths.group(hit.project, 'milestone', hit.id);
    case 'todo':
      return paths.task(hit.project, hit.taskId ?? hit.id, 'timeline', 'todos');
    case 'attachment':
      return paths.task(hit.project, hit.taskId ?? hit.id);
    case 'project':
      return paths.project(hit.project);
    case 'inbox':
      return `${paths.inbox}?item=${encodeURIComponent(hit.id)}`;
  }
}

export function openSearchHit(hit: SearchHit, navigate: (to: string) => void): void {
  navigate(hitUrl(hit));
}

type Option = { kind: 'hit'; hit: SearchHit } | { kind: 'all' } | { kind: 'recent'; q: string };

export type SearchMode = 'button' | 'dropdown' | 'page';

export const searchMode = (open: boolean, onPage: boolean): SearchMode => (onPage ? 'page' : open ? 'dropdown' : 'button');

export function SearchControl() {
  const [loc, navigate] = useLocation();
  const urlSearch = useUrlSearch();
  const onPage = loc === '/search';
  const pageQ = onPage ? parseSearchUrl(urlSearch).q : '';
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [dq, setDq] = useState('');
  const [active, setActive] = useState(0);
  const [tip, setTip] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  useKeepInView(popRef);
  useKeepInView(tipRef, tip);
  const returnTo = useRef<HTMLElement | null>(null);
  const pushed = useRef<string | null>(null);
  const tipTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const listId = useId();
  const mode = searchMode(open, onPage);
  const shown = mode !== 'button';
  const dropdown = mode === 'dropdown';

  useEffect(() => {
    if (mode === 'page') setOpen(false);
  }, [mode]);

  useEffect(() => {
    if (!shown) return;
    clearTimeout(tipTimer.current);
    setTip(false);
  }, [shown]);

  useEffect(() => {
    if (onPage && pageQ !== pushed.current) setText(pageQ);
  }, [onPage, pageQ]);

  useEffect(() => {
    const f = () => {
      if (mode === 'button') returnTo.current = document.activeElement as HTMLElement | null;
      if (mode !== 'page') setOpen(true);
      requestAnimationFrame(() => input.current?.focus());
      input.current?.focus();
    };
    openers.add(f);
    return () => void openers.delete(f);
  }, [mode]);

  useEffect(() => {
    const t = setTimeout(() => setDq(text.trim()), QUICK_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [text]);

  useEffect(() => {
    if (!onPage || text === pageQ) return;
    const t = setTimeout(() => {
      pushed.current = text;
      navigate(searchUrl({ ...parseSearchUrl(urlSearch), q: text, task: undefined, taskIn: undefined, tab: undefined }), { replace: true });
    }, URL_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [text, onPage, pageQ, urlSearch, navigate]);

  useEffect(() => {
    if (!dropdown) return;
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [dropdown]);

  useEffect(() => () => clearTimeout(tipTimer.current), []);

  const result = useSearch(dropdown ? dq : '', { perType: 3 });
  const totalQ = useSearchTotal(dropdown ? dq : '');
  const typed = text.trim() !== '';
  const data = dropdown && typed && dq !== '' ? result.data : undefined;
  const groups = useMemo(
    () => (data ? GROUPS.map((g) => ({ ...g, hits: data.filter((h) => h.type === g.type) })).filter((g) => g.hits.length > 0) : []),
    [data],
  );
  const recent = dropdown && !typed ? recentSearches.list() : [];
  const [stay, setStay] = useState(false);
  const panel = dropdown && (recent.length > 0 || data !== undefined || (stay && typed));
  useEffect(() => setStay(panel), [panel]);
  const options: Option[] = useMemo(() => {
    if (recent.length) return recent.map((q) => ({ kind: 'recent', q }) as Option);
    const hits: Option[] = groups.flatMap((g) => g.hits.map((hit) => ({ kind: 'hit', hit }) as Option));
    return hits.length ? [...hits, { kind: 'all' }] : [];
  }, [groups, recent.join('\u0000')]);

  useEffect(() => setActive(0), [dq, dropdown]);

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) (returnTo.current ?? input.current)?.focus?.();
  };
  const goResults = () => {
    const q = text.trim();
    if (!q) return;
    recentSearches.push(q);
    setOpen(false);
    pushed.current = q;
    navigate(paths.search({ q }));
  };
  const choose = (o: Option | undefined) => {
    if (!o) return;
    if (o.kind === 'recent') {
      setText(o.q);
      input.current?.focus();
      return;
    }
    if (o.kind === 'all') return goResults();
    recentSearches.push(text);
    setOpen(false);
    setText('');
    openSearchHit(o.hit, navigate);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (onPage) return input.current?.blur();
      if (text) setText('');
      else close(true);
      return;
    }
    if (!dropdown) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (options.length) setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (e.metaKey || e.ctrlKey || (typed && dq !== text.trim())) goResults();
      else choose(options[active]);
    }
  };

  const showTip = () => {
    clearTimeout(tipTimer.current);
    tipTimer.current = setTimeout(() => setTip(true), TOOLTIP_MS);
  };
  const hideTip = () => {
    clearTimeout(tipTimer.current);
    setTip(false);
  };

  const optId = (i: number) => `${listId}-o${i}`;
  let index = -1;
  const total = totalQ.data && totalQ.data && dq === text.trim() ? totalQ.data.total : undefined;

  return (
    <div className={`gp-qs${shown ? ' is-open' : ''}`} ref={root}>
      {!shown ? (
        <>
          <button
            type="button"
            className="gp-topbar__searchbtn"
            aria-label="Search"
            onClick={openTopSearch}
            onMouseEnter={showTip}
            onMouseLeave={hideTip}
            onFocus={(e) => e.currentTarget.matches(':focus-visible') && showTip()}
            onBlur={hideTip}
          >
            <Icon name="search" size={16} />
          </button>
          {tip && (
            <span ref={tipRef} className="gp-qs__tip" role="tooltip">
              Search <kbd className="gp-qs__kbd">⌘K</kbd>
            </span>
          )}
        </>
      ) : (
        <div className="gp-qs__field">
          <span className="gp-qs__icon">
            <Icon name="search" size={14} />
          </span>
          <input
            ref={input}
            className="gp-qs__input"
            dir="auto"
            role="combobox"
            aria-label="Search"
            aria-expanded={panel}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={dropdown && options[active] ? optId(active) : undefined}
            placeholder="Search projects, tasks, to-dos…"
            value={text}
            autoFocus={!onPage}
            onChange={(e) => {
              setText(e.target.value);
              if (!onPage) setOpen(true);
            }}
            onKeyDown={onKeyDown}
          />
          {text ? (
            <button type="button" className="gp-qs__clear" aria-label="Clear search" onMouseDown={(e) => e.preventDefault()} onClick={() => setText('')}>
              <Icon name="close" size={12} />
            </button>
          ) : (
            !onPage && (
              <kbd className="gp-qs__kbd" aria-hidden="true">
                esc
              </kbd>
            )
          )}
        </div>
      )}
      {panel && (
        <div ref={popRef} className="gp-qs__pop" id={listId} role="listbox" aria-label="Search results">
          {recent.length > 0 && (
            <div role="group" aria-label="Recent">
              <div className="gp-qs__label">Recent</div>
              {recent.map((q) => {
                const i = ++index;
                return (
                  <div
                    key={q}
                    id={optId(i)}
                    role="option"
                    aria-selected={i === active}
                    className={`gp-qs__row gp-qs__row--recent${i === active ? ' is-active' : ''}`}
                    onMouseMove={() => i !== active && setActive(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => choose({ kind: 'recent', q })}
                  >
                    <span className="gp-qs__recent-icon">
                      <Icon name="search" size={12} />
                    </span>
                    <span className="gp-qs__title" dir="auto">
                      {q}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
          {data !== undefined && groups.length === 0 && <div className="gp-qs__none">No matches</div>}
          {groups.map((g) => (
            <div key={g.type} role="group" aria-label={g.label}>
              <div className="gp-qs__label">{g.label}</div>
              {g.hits.map((h) => {
                const i = ++index;
                return (
                  <div
                    key={`${h.type}:${h.id}`}
                    id={optId(i)}
                    role="option"
                    aria-selected={i === active}
                    className={`gp-qs__row${i === active ? ' is-active' : ''}`}
                    onMouseMove={() => i !== active && setActive(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => choose({ kind: 'hit', hit: h })}
                  >
                    <TypeIcon hit={h} />
                    <span className="gp-qs__text">
                      <span className="gp-qs__title" dir="auto" title={h.title}>
                        <Match text={h.title} term={dq} />
                      </span>
                      <span className="gp-qs__path" dir="auto" title={h.path}>
                        {h.path}
                      </span>
                    </span>
                    {h.type === 'task' && <StatusPill hit={h} />}
                  </div>
                );
              })}
            </div>
          ))}
          {groups.length > 0 &&
            (() => {
              const i = ++index;
              return (
                <div
                  id={optId(i)}
                  role="option"
                  aria-selected={i === active}
                  className={`gp-qs__row gp-qs__row--all${i === active ? ' is-active' : ''}`}
                  onMouseMove={() => i !== active && setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={goResults}
                >
                  <span className="gp-qs__title">{total === undefined ? 'Show all results' : total === 1 ? 'Show 1 result' : `Show all ${total} results`}</span>
                  <kbd className="gp-qs__kbd" aria-hidden="true">
                    ⌘↵
                  </kbd>
                </div>
              );
            })()}
        </div>
      )}
    </div>
  );
}
