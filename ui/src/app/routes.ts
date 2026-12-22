import type { SearchType } from '../api/types';
import type { SettingsPage } from '../screens/settings/sheetState';

export type ProjectTab = 'timeline' | 'list' | 'updates';
export type PaneTab = 'details' | 'todos' | 'log';
export const PROJECT_TABS: readonly ProjectTab[] = ['timeline', 'list', 'updates'];
export const isTab = (s: string | undefined): s is ProjectTab => PROJECT_TABS.includes(s as ProjectTab);

const enc = encodeURIComponent;

export const paths = {
  home: '/',
  inbox: '/inbox',
  archive: '/archive',
  settings: (page?: SettingsPage) => (page ? `/settings/${page}` : '/settings'),
  menubar: '/menubar',
  intro: '/intro',
  projectSettings: (slug: string) => `/p/${enc(slug)}/settings`,
  project: (slug: string, tab: ProjectTab = 'timeline') => `/p/${enc(slug)}/${tab}`,
  archivedProject: (slug: string) => `/p/${enc(slug)}?archived=1`,
  task: (slug: string, taskId: string, tab: ProjectTab = 'timeline', paneTab?: PaneTab) =>
    `${paths.project(slug, tab)}?task=${enc(taskId)}${paneTab && paneTab !== 'details' ? `&tab=${paneTab}` : ''}`,
  search: (state: Partial<SearchUrlState> = {}) => searchUrl(state),
  newTask: (slug: string, opts: { milestoneId?: string; title?: string; inboxId?: string; tab?: ProjectTab } = {}) => {
    const q = new URLSearchParams({ new: 'task' });
    if (opts.milestoneId) q.set('milestone', opts.milestoneId);
    if (opts.title) q.set('title', opts.title);
    if (opts.inboxId) q.set('inbox', opts.inboxId);
    return `${paths.project(slug, opts.tab)}?${q}`;
  },
  newMilestone: (slug: string, tab: ProjectTab = 'timeline') => `${paths.project(slug, tab)}?new=milestone`,
  group: (slug: string, kind: 'milestone' | 'area', id: string, tab: ProjectTab = 'timeline') => `${paths.project(slug, tab)}?${kind}=${enc(id)}`,
};

export type PaneState =
  | { kind: 'task'; taskId: string; tab?: PaneTab }
  | { kind: 'newTask'; milestoneId?: string; title?: string; inboxId?: string }
  | { kind: 'newMilestone' }
  | { kind: 'group'; group: 'milestone' | 'area'; id: string };

export function parsePane(search: string): PaneState | null {
  const q = new URLSearchParams(search);
  const task = q.get('task');
  if (task) {
    const tab = q.get('tab');
    return tab === 'todos' || tab === 'log' || tab === 'details' ? { kind: 'task', taskId: task, tab } : { kind: 'task', taskId: task };
  }
  const n = q.get('new');
  if (n === 'task') return { kind: 'newTask', milestoneId: q.get('milestone') ?? undefined, title: q.get('title') ?? undefined, inboxId: q.get('inbox') ?? undefined };
  if (n === 'milestone') return { kind: 'newMilestone' };
  if (n) return null;
  const ms = q.get('milestone');
  if (ms) return { kind: 'group', group: 'milestone', id: ms };
  const area = q.get('area');
  if (area) return { kind: 'group', group: 'area', id: area };
  return null;
}

export function stripPane(search: string): string {
  const q = new URLSearchParams(search);
  for (const k of ['task', 'new', 'milestone', 'area', 'title', 'inbox', 'tab', 'task_in']) q.delete(k);
  const s = q.toString();
  return s ? `?${s}` : '';
}

export type SearchStatusFilter = 'open' | 'review' | 'done';
export type SearchPrio = 'p1' | 'p2' | 'p3';
export type SearchBy = 'manual' | 'ai' | 'together';
export type SearchSortKey = 'relevance' | 'due' | 'start' | 'updated' | 'priority' | 'name';

export interface SearchUrlState {
  q: string;
  type?: SearchType;
  in: string[];
  status: SearchStatusFilter[];
  prio: SearchPrio[];
  by: SearchBy[];
  when?: string;
  archived: boolean;
  sort: SearchSortKey;
  group: boolean;
  task?: string;
  taskIn?: string;
  tab?: PaneTab;
}

const SEARCH_TYPES: SearchType[] = ['task', 'todo', 'milestone', 'project', 'attachment', 'inbox'];
const SORT_KEYS: SearchSortKey[] = ['relevance', 'due', 'start', 'updated', 'priority', 'name'];

function listParam<T extends string>(q: URLSearchParams, k: string, allowed: readonly T[]): T[] {
  return (q.get(k) ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is T => allowed.includes(s as T));
}

export function parseSearchUrl(search: string): SearchUrlState {
  const q = new URLSearchParams(search);
  const type = q.get('type');
  const sort = q.get('sort');
  const tab = q.get('tab');
  return {
    q: q.get('q') ?? '',
    type: SEARCH_TYPES.includes(type as SearchType) ? (type as SearchType) : undefined,
    in: (q.get('in') ?? '').split(',').map((s) => s.trim()).filter(Boolean),
    status: listParam(q, 'status', ['open', 'review', 'done'] as const),
    prio: listParam(q, 'prio', ['p1', 'p2', 'p3'] as const),
    by: listParam(q, 'by', ['manual', 'ai', 'together'] as const),
    when: q.get('when') || undefined,
    archived: q.get('archived') === '1',
    sort: SORT_KEYS.includes(sort as SearchSortKey) ? (sort as SearchSortKey) : 'relevance',
    group: q.get('group') === '1',
    task: q.get('task') || undefined,
    taskIn: q.get('task_in') || undefined,
    tab: tab === 'todos' || tab === 'log' || tab === 'details' ? tab : undefined,
  };
}

export function searchQuery(s: Partial<SearchUrlState>): string {
  const q = new URLSearchParams();
  q.set('q', s.q ?? '');
  if (s.type) q.set('type', s.type);
  if (s.in?.length) q.set('in', s.in.join(','));
  if (s.status?.length) q.set('status', s.status.join(','));
  if (s.prio?.length) q.set('prio', s.prio.join(','));
  if (s.by?.length) q.set('by', s.by.join(','));
  if (s.when) q.set('when', s.when);
  if (s.archived) q.set('archived', '1');
  if (s.sort && s.sort !== 'relevance') q.set('sort', s.sort);
  if (s.group) q.set('group', '1');
  if (s.task) q.set('task', s.task);
  if (s.task && s.taskIn) q.set('task_in', s.taskIn);
  if (s.task && s.tab && s.tab !== 'details') q.set('tab', s.tab);
  return q.toString();
}

export function searchUrl(s: Partial<SearchUrlState>): string {
  return `/search?${searchQuery(s)}`;
}
