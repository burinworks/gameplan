import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Executor, Priority, TreeTask } from '../../api/types';
import { Segmented, Toggle } from '../../ui';
import './filters.css';

export interface ProjectView {
  groupBy: 'milestone' | 'area';
  priority: Priority[];
  executor: Executor[];
  importantOnly: boolean;
  show: { priority: boolean; executor: boolean; important: boolean };
}

export const DEFAULT_VIEW: ProjectView = {
  groupBy: 'milestone',
  priority: [],
  executor: [],
  importantOnly: false,
  show: { priority: false, executor: false, important: true },
};

/** What both resets apply: the counted filters only; Group by and Show on bars stay. */
export const CLEARED_FILTERS = { priority: [], executor: [], importantOnly: false } satisfies Partial<ProjectView>;

const PRIORITIES: { value: Priority; label: string }[] = [
  { value: 'p1', label: 'P1' },
  { value: 'p2', label: 'P2' },
  { value: 'p3', label: 'P3' },
];
const EXECUTORS: { value: Executor; label: string }[] = [
  { value: 'manual', label: 'Me' },
  { value: 'ai', label: 'AI' },
  { value: 'together', label: 'Together' },
];

const viewKey = (slug: string): string => `gameplan.view.${slug}`;

/** Reads a stored view, keeping only well-formed fields; anything else falls back to the default. */
function loadView(slug: string): ProjectView {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(viewKey(slug)) ?? 'null');
    if (!raw || typeof raw !== 'object') return DEFAULT_VIEW;
    const r = raw as Partial<Record<keyof ProjectView, unknown>>;
    const pick = <T extends string>(v: unknown, ok: readonly T[]): T[] => (Array.isArray(v) ? v.filter((x): x is T => ok.includes(x as T)) : []);
    const show = (r.show && typeof r.show === 'object' ? r.show : {}) as Record<string, unknown>;
    const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);
    return {
      groupBy: r.groupBy === 'area' ? 'area' : 'milestone',
      priority: pick(r.priority, ['p1', 'p2', 'p3'] as const),
      executor: pick(r.executor, ['manual', 'ai', 'together'] as const),
      importantOnly: bool(r.importantOnly, false),
      show: {
        priority: bool(show.priority, DEFAULT_VIEW.show.priority),
        executor: bool(show.executor, DEFAULT_VIEW.show.executor),
        important: bool(show.important, DEFAULT_VIEW.show.important),
      },
    };
  } catch {
    return DEFAULT_VIEW;
  }
}

/** The project's view (group by, filters, bar badges), kept per project in localStorage. Works without storage. */
export function useProjectView(slug: string): [ProjectView, (patch: Partial<ProjectView>) => void] {
  const [state, setState] = useState(() => ({ slug, view: loadView(slug) }));
  const view = state.slug === slug ? state.view : loadView(slug);
  if (state.slug !== slug) setState({ slug, view });
  const patch = useCallback(
    (p: Partial<ProjectView>) => {
      setState((cur) => {
        const base = cur.slug === slug ? cur.view : loadView(slug);
        const next = { ...base, ...p };
        try {
          localStorage.setItem(viewKey(slug), JSON.stringify(next));
        } catch {
          /* storage unavailable: the view lasts for this session only */
        }
        return { slug, view: next };
      });
    },
    [slug],
  );
  return [view, patch];
}

/** Whether a task passes the view's filters. Empty lists mean "all". */
export function matchesView(t: TreeTask, v: ProjectView): boolean {
  if (v.priority.length && !v.priority.includes(t.priority)) return false;
  if (v.executor.length && !v.executor.includes(t.executor)) return false;
  if (v.importantOnly && !t.important) return false;
  return true;
}

/** Number of active filters (priority, done by, important only); group by and bar badges don't count. */
export const activeFilters = (v: ProjectView): number => (v.priority.length ? 1 : 0) + (v.executor.length ? 1 : 0) + (v.importantOnly ? 1 : 0);

function FilterGlyph() {
  return (
    <svg className="gp-icon" width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M4 6h16M7 12h10M10 18h4" />
    </svg>
  );
}

function Chips<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T[]; onChange: (v: T[]) => void }) {
  return (
    <div className="pj-filters__chips">
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            className="pj-filters__chip"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== o.value) : [...value, o.value])}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Secondary "Filters" button (with an accent count when filters are active) and its 340px popover (S4). */
export function Filters({ view, onChange }: { view: ProjectView; onChange: (patch: Partial<ProjectView>) => void }) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const open = pos !== null;
  const count = activeFilters(view);

  const place = useCallback(() => {
    const r = btn.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) });
  }, []);
  const close = (refocus = true) => {
    setPos(null);
    if (refocus) btn.current?.focus();
  };

  useLayoutEffect(() => {
    if (open) pop.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus();
    // focus once when opened
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      const t = e.target as Node;
      // Menus and other popovers live in their own layers; only a click on the page closes this one.
      if (!pop.current?.contains(t) && !btn.current?.contains(t)) setPos(null);
    };
    window.addEventListener('mousedown', down);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('mousedown', down);
      window.removeEventListener('resize', place);
    };
  }, [open, place]);

  const set = <K extends keyof ProjectView['show']>(k: K, v: boolean) => onChange({ show: { ...view.show, [k]: v } });

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`gp-btn gp-btn--secondary pj-hbtn${open ? ' is-open' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={count ? `Filters ${count}` : 'Filters'}
        onClick={() => (open ? close() : place())}
      >
        <FilterGlyph />
        Filters
        {count > 0 && <span className="pj-filters__count num">{count}</span>}
      </button>
      {open &&
        createPortal(
          <div
            ref={pop}
            className="pj-filters"
            role="dialog"
            aria-label="Filters"
            style={{ top: pos.top, right: pos.right }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                close();
              }
            }}
          >
            <div className="pj-filters__grid">
              <span className="pj-filters__lbl">Group by</span>
              <Segmented
                label="Group by"
                options={[
                  { value: 'milestone', label: 'Milestone' },
                  { value: 'area', label: 'Area' },
                ]}
                value={view.groupBy}
                onChange={(g) => onChange({ groupBy: g })}
              />
              <span className="pj-filters__lbl">Priority</span>
              <Chips options={PRIORITIES} value={view.priority} onChange={(priority) => onChange({ priority })} />
              <span className="pj-filters__lbl">Done by</span>
              <Chips options={EXECUTORS} value={view.executor} onChange={(executor) => onChange({ executor })} />
              <span className="pj-filters__lbl">Important only</span>
              <Toggle label="Important only" checked={view.importantOnly} onChange={(importantOnly) => onChange({ importantOnly })} />
            </div>
            <div className="pj-filters__rule" />
            <div className="pj-filters__show">
              <span className="pj-filters__cap">Show on bars</span>
              <span>Priority</span>
              <Toggle label="Show priority" checked={view.show.priority} onChange={(v) => set('priority', v)} />
              <span>Done by</span>
              <Toggle label="Show done by" checked={view.show.executor} onChange={(v) => set('executor', v)} />
              <span>Important</span>
              <Toggle label="Show important" checked={view.show.important} onChange={(v) => set('important', v)} />
            </div>
            <div>
              <button type="button" className="pj-filters__reset" onClick={() => onChange(CLEARED_FILTERS)}>
                Reset
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
