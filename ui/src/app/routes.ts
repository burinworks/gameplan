export type ProjectTab = 'timeline' | 'list' | 'updates';
export const PROJECT_TABS: readonly ProjectTab[] = ['timeline', 'list', 'updates'];
export const isTab = (s: string | undefined): s is ProjectTab => PROJECT_TABS.includes(s as ProjectTab);

const enc = encodeURIComponent;

export const paths = {
  home: '/',
  inbox: '/inbox',
  archive: '/archive',
  settings: '/settings',
  menubar: '/menubar',
  projectSettings: (slug: string) => `/p/${enc(slug)}/settings`,
  project: (slug: string, tab: ProjectTab = 'timeline') => `/p/${enc(slug)}/${tab}`,
  archivedProject: (slug: string) => `/p/${enc(slug)}?archived=1`,
  task: (slug: string, taskId: string, tab: ProjectTab = 'timeline') => `${paths.project(slug, tab)}?task=${enc(taskId)}`,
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
  | { kind: 'task'; taskId: string }
  | { kind: 'newTask'; milestoneId?: string; title?: string; inboxId?: string }
  | { kind: 'newMilestone' }
  | { kind: 'group'; group: 'milestone' | 'area'; id: string };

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

export function stripPane(search: string): string {
  const q = new URLSearchParams(search);
  for (const k of ['task', 'new', 'milestone', 'area', 'title', 'inbox']) q.delete(k);
  const s = q.toString();
  return s ? `?${s}` : '';
}
