export type ProjectTab = 'timeline' | 'list' | 'updates';
export const PROJECT_TABS: readonly ProjectTab[] = ['timeline', 'list', 'updates'];
export const isTab = (s: string | undefined): s is ProjectTab => PROJECT_TABS.includes(s as ProjectTab);

const enc = encodeURIComponent;

export const paths = {
  home: '/',
  inbox: '/inbox',
  archive: '/archive',
  settings: '/settings',
  /** The menu bar popover (its own window in the app; no sidebar). */
  menubar: '/menubar',
  /** Project settings page (`/p/:slug/settings`). */
  projectSettings: (slug: string) => `/p/${enc(slug)}/settings`,
  project: (slug: string, tab: ProjectTab = 'timeline') => `/p/${enc(slug)}/${tab}`,
  /** An archived project, read-only (`?archived=1`). */
  archivedProject: (slug: string) => `/p/${enc(slug)}?archived=1`,
  /** Project route with the task pane open (`?task=<id>`). */
  task: (slug: string, taskId: string, tab: ProjectTab = 'timeline') => `${paths.project(slug, tab)}?task=${enc(taskId)}`,
  /** Project route with the new-task pane open. */
  newTask: (slug: string, opts: { milestoneId?: string; title?: string; inboxId?: string; tab?: ProjectTab } = {}) => {
    const q = new URLSearchParams({ new: 'task' });
    if (opts.milestoneId) q.set('milestone', opts.milestoneId);
    if (opts.title) q.set('title', opts.title);
    if (opts.inboxId) q.set('inbox', opts.inboxId);
    return `${paths.project(slug, opts.tab)}?${q}`;
  },
  /** Project route with the new-milestone pane open. */
  newMilestone: (slug: string, tab: ProjectTab = 'timeline') => `${paths.project(slug, tab)}?new=milestone`,
  /** Project route with a milestone or area open in the pane (`?milestone=<id>` / `?area=<id>`). */
  group: (slug: string, kind: 'milestone' | 'area', id: string, tab: ProjectTab = 'timeline') => `${paths.project(slug, tab)}?${kind}=${enc(id)}`,
};

export type PaneState =
  | { kind: 'task'; taskId: string }
  | { kind: 'newTask'; milestoneId?: string; title?: string; inboxId?: string }
  | { kind: 'newMilestone' }
  | { kind: 'group'; group: 'milestone' | 'area'; id: string };

/** Reads the pane state out of a query string (with or without leading `?`). */
export function parsePane(search: string): PaneState | null {
  const q = new URLSearchParams(search);
  const task = q.get('task');
  if (task) return { kind: 'task', taskId: task };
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

/** Query string without any pane params (leading `?` included when non-empty). */
export function stripPane(search: string): string {
  const q = new URLSearchParams(search);
  for (const k of ['task', 'new', 'milestone', 'area', 'title', 'inbox']) q.delete(k);
  const s = q.toString();
  return s ? `?${s}` : '';
}
