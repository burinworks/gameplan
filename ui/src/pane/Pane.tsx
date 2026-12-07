import { useCallback, useRef } from 'react';
import { navigate as browserNavigate } from 'wouter/use-browser-location';
import { useLocation, useSearch } from 'wouter';
import { isTab, parsePane, paths, stripPane, type ProjectTab } from '../app/routes';
import { GroupPaneRoute } from './GroupPane';
import { NewMilestone } from './NewMilestone';
import { NewTask } from './NewTask';
import { TaskPane } from './TaskPane';
import { MOTION, usePresence } from '../ui/motion';
import './pane.css';

const tabOf = (pathname: string): ProjectTab => {
  const t = pathname.split('/')[3];
  return isTab(t) ? t : 'timeline';
};

export function useCloseTask(): () => void {
  const [loc, navigate] = useLocation();
  const search = useSearch();
  return useCallback(() => navigate(loc + stripPane(search)), [loc, search, navigate]);
}

export function useDropTask(): () => void {
  const [loc, navigate] = useLocation();
  const search = useSearch();
  return useCallback(() => navigate(loc + stripPane(search), { replace: true }), [loc, search, navigate]);
}

export function usePaneNav() {
  const [loc, navigate] = useLocation();
  return {
    openTask: (slug: string, id: string) => navigate(paths.task(slug, id, tabOf(loc))),
    openNewTask: (slug: string, opts: { milestoneId?: string; title?: string; inboxId?: string } = {}) => navigate(paths.newTask(slug, { ...opts, tab: tabOf(loc) })),
    openNewMilestone: (slug: string) => navigate(paths.newMilestone(slug, tabOf(loc))),
    openGroup: (slug: string, kind: 'milestone' | 'area', id: string) => navigate(paths.group(slug, kind, id, tabOf(loc))),
  };
}

export function openTask(slug: string, id: string): void {
  browserNavigate(paths.task(slug, id, tabOf(location.pathname)));
}

export function Pane({ slug, readOnly, outsideProject }: { slug: string; readOnly?: boolean; outsideProject?: boolean }) {
  const search = useSearch();
  const parsed = parsePane(search);
  const live = !parsed || (readOnly && (parsed.kind === 'newTask' || parsed.kind === 'newMilestone')) || (outsideProject && parsed.kind !== 'task') ? null : parsed;
  const last = useRef(live);
  if (live) last.current = live;
  const presence = usePresence(live !== null, MOTION.d2);
  const state = live ?? last.current;
  if (!presence.mounted || !state) return null;
  return (
    <aside className="gp-pane" aria-label="Details" data-state={presence.state} inert={presence.state === 'closing' || undefined}>
      {state.kind === 'task' && <TaskPane key={state.taskId} taskId={state.taskId} slug={slug} readOnly={readOnly} initialTab={state.tab} outsideProject={outsideProject} />}
      {state.kind === 'newTask' && (
        <NewTask key={`${state.milestoneId}|${state.title}|${state.inboxId}`} slug={slug} milestoneId={state.milestoneId} title={state.title} inboxId={state.inboxId} />
      )}
      {state.kind === 'newMilestone' && <NewMilestone slug={slug} />}
      {state.kind === 'group' && <GroupPaneRoute key={`${state.group}:${state.id}`} slug={slug} kind={state.group} id={state.id} />}
    </aside>
  );
}
