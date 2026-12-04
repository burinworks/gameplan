import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useProjects } from '../../api/hooks';
import type { SearchResult, SearchType } from '../../api/types';
import type { SearchBy, SearchPrio, SearchSortKey, SearchStatusFilter, SearchUrlState } from '../../app/routes';
import { Icon } from '../../ui/Icon';
import { Toggle } from '../../ui/Toggle';
import { useKeepInView } from '../../ui/keepInView';

export const TABS: { value: SearchType | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'task', label: 'Tasks' },
  { value: 'todo', label: 'To-dos' },
  { value: 'milestone', label: 'Milestones' },
  { value: 'project', label: 'Projects' },
  { value: 'attachment', label: 'Links' },
  { value: 'inbox', label: 'Inbox' },
];

export const SORTS: { value: SearchSortKey; label: string }[] = [
  { value: 'relevance', label: 'Relevance' },
  { value: 'due', label: 'Due date' },
  { value: 'start', label: 'Start date' },
  { value: 'updated', label: 'Recently updated' },
  { value: 'priority', label: 'Priority' },
  { value: 'name', label: 'Name' },
];

const STATUS: { value: SearchStatusFilter; label: string; chip: string }[] = [
  { value: 'open', label: 'Open', chip: 'Open' },
  { value: 'review', label: 'In review', chip: 'Review' },
  { value: 'done', label: 'Done', chip: 'Done' },
];
const PRIO: { value: SearchPrio; label: string }[] = [
  { value: 'p1', label: 'P1' },
  { value: 'p2', label: 'P2' },
  { value: 'p3', label: 'P3' },
];
const BY: { value: SearchBy; label: string }[] = [
  { value: 'manual', label: 'Me' },
  { value: 'ai', label: 'AI' },
  { value: 'together', label: 'Together' },
];
const WHEN: { value: string; label: string }[] = [
  { value: 'overdue', label: 'Overdue' },
  { value: 'week', label: 'This week' },
  { value: '2weeks', label: 'Next 2 weeks' },
];

export const hasFilters = (s: SearchUrlState): boolean => s.in.length + s.status.length + s.prio.length + s.by.length > 0 || !!s.when;
export const clearFilters = (s: SearchUrlState): SearchUrlState => ({ ...s, in: [], status: [], prio: [], by: [], when: undefined });

function Dropdown({ label, children, align = 'start', className }: { label: ReactNode; children: (close: () => void) => ReactNode; align?: 'start' | 'end'; className?: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useKeepInView(menu, open);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key, true);
    };
  }, [open]);
  return (
    <div className={`gp-results__dd${className ? ` ${className}` : ''}`} ref={root}>
      <button type="button" className="gp-results__ddbtn" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {label}
        <Icon name="chevronDown" size={12} />
      </button>
      {open && <div ref={menu} className={`gp-results__menu gp-results__menu--${align}`}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

function Checks<T extends string>({ name, options, value, onChange }: { name: string; options: { value: T; label: string }[]; value: T[]; onChange: (v: T[]) => void }) {
  return (
    <div role="group" aria-label={name}>
      {options.map((o) => (
        <label key={o.value} className="gp-results__check">
          <input
            type="checkbox"
            checked={value.includes(o.value)}
            onChange={(e) => onChange(e.target.checked ? [...value, o.value] : value.filter((v) => v !== o.value))}
          />
          <span dir="auto">{o.label}</span>
        </label>
      ))}
    </div>
  );
}

function DatesMenu({ value, onChange, close }: { value?: string; onChange: (v?: string) => void; close: () => void }) {
  const range = value && value.includes('..') ? value.split('..') : null;
  const [custom, setCustom] = useState(!!range);
  const [from, setFrom] = useState(range?.[0] ?? '');
  const [to, setTo] = useState(range?.[1] ?? '');
  return (
    <div role="group" aria-label="Dates">
      {WHEN.map((w) => (
        <label key={w.value} className="gp-results__check">
          <input
            type="radio"
            name="gp-results-when"
            checked={value === w.value}
            onChange={() => {
              onChange(w.value);
              close();
            }}
          />
          <span>{w.label}</span>
        </label>
      ))}
      <label className="gp-results__check">
        <input type="radio" name="gp-results-when" checked={custom} onChange={() => setCustom(true)} />
        <span>Custom range…</span>
      </label>
      {custom && (
        <div className="gp-results__range">
          <input type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} />
          <input type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} />
          <button
            type="button"
            className="gp-results__apply"
            disabled={!from || !to || from > to}
            onClick={() => {
              onChange(`${from}..${to}`);
              close();
            }}
          >
            Apply
          </button>
        </div>
      )}
    </div>
  );
}

function whenLabel(w: string): string {
  return WHEN.find((x) => x.value === w)?.label ?? w.replace('..', ' – ');
}

export function SearchTabs({ s, counts, onChange }: { s: SearchUrlState; counts?: SearchResult['counts']; onChange: (t?: SearchType) => void }) {
  const current = s.type ?? 'all';
  return (
    <div className="gp-results__tabs" role="tablist" aria-label="Type">
      {TABS.map((t) => {
        const n = counts?.[t.value];
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={current === t.value}
            className={`gp-results__tab${n === 0 ? ' is-empty' : ''}`}
            onClick={() => onChange(t.value === 'all' ? undefined : (t.value as SearchType))}
          >
            {t.label}
            {n !== undefined && <span className="gp-results__tabcount num">{n}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function SortMenu({ s, onChange }: { s: SearchUrlState; onChange: (p: Partial<SearchUrlState>) => void }) {
  const current = SORTS.find((x) => x.value === s.sort)?.label ?? 'Relevance';
  return (
    <Dropdown label={<span>{`Sort ${current}`}</span>} align="end" className="gp-results__sort">
      {(close) => (
        <div role="menu" aria-label="Sort">
          {SORTS.map((o) => (
            <button
              key={o.value}
              type="button"
              role="menuitemradio"
              aria-checked={s.sort === o.value}
              className="gp-results__item"
              onClick={() => {
                onChange({ sort: o.value });
                close();
              }}
            >
              <span>{o.label}</span>
              {s.sort === o.value && <Icon name="check" size={12} />}
            </button>
          ))}
          <div className="gp-results__sep" />
          <div className="gp-results__item gp-results__item--toggle">
            <span>Group by type</span>
            <Toggle checked={s.group} onChange={(v) => onChange({ group: v })} label="Group by type" />
          </div>
        </div>
      )}
    </Dropdown>
  );
}

export function SearchFilters({ s, onChange }: { s: SearchUrlState; onChange: (p: Partial<SearchUrlState>) => void }) {
  const projects = useProjects('all');
  const projectOpts = (projects.data ?? []).map((p) => ({ value: p.slug, label: p.name }));
  const chips: { key: string; label: string; clear: Partial<SearchUrlState> }[] = [];
  if (s.in.length) chips.push({ key: 'in', label: `Project ${s.in.join(', ')}`, clear: { in: [] } });
  if (s.status.length) chips.push({ key: 'status', label: `Status ${s.status.map((v) => STATUS.find((x) => x.value === v)!.chip).join(', ')}`, clear: { status: [] } });
  if (s.prio.length) chips.push({ key: 'prio', label: `Priority ${s.prio.map((v) => v.toUpperCase()).join(', ')}`, clear: { prio: [] } });
  if (s.by.length) chips.push({ key: 'by', label: `Done by ${s.by.map((v) => BY.find((x) => x.value === v)!.label).join(', ')}`, clear: { by: [] } });
  if (s.when) chips.push({ key: 'when', label: `Dates ${whenLabel(s.when)}`, clear: { when: undefined } });

  return (
    <div className="gp-results__filters">
      <Dropdown label="Project">{() => <Checks name="Project" options={projectOpts} value={s.in} onChange={(v) => onChange({ in: v })} />}</Dropdown>
      <Dropdown label="Status">{() => <Checks name="Status" options={STATUS} value={s.status} onChange={(v) => onChange({ status: v })} />}</Dropdown>
      <Dropdown label="Priority">{() => <Checks name="Priority" options={PRIO} value={s.prio} onChange={(v) => onChange({ prio: v })} />}</Dropdown>
      <Dropdown label="Done by">{() => <Checks name="Done by" options={BY} value={s.by} onChange={(v) => onChange({ by: v })} />}</Dropdown>
      <Dropdown label="Dates">{(close) => <DatesMenu value={s.when} onChange={(w) => onChange({ when: w })} close={close} />}</Dropdown>
      {chips.map((c) => (
        <span key={c.key} className="gp-results__chip">
          <span dir="auto">{c.label}</span>
          <button type="button" className="gp-results__chipx" aria-label={`Remove ${c.label}`} onClick={() => onChange(c.clear)}>
            <Icon name="close" size={10} />
          </button>
        </span>
      ))}
      {chips.length > 0 && (
        <button type="button" className="gp-results__clear" onClick={() => onChange({ in: [], status: [], prio: [], by: [], when: undefined })}>
          Clear
        </button>
      )}
      <span className="gp-results__archived">
        <span>Include archived</span>
        <Toggle checked={s.archived} onChange={(v) => onChange({ archived: v })} label="Include archived" />
      </span>
    </div>
  );
}
