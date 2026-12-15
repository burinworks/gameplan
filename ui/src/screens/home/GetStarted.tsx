import { useState } from 'react';
import { useLocation } from 'wouter';
import { useOnboarding, usePatchSettings, type GetStartedId } from '../../api/hooks';
import { useAppActions } from '../../app/appActions';
import { paths } from '../../app/routes';
import { RemoveDemo } from '../../sheets/RemoveDemo';
import { Button, Checkbox } from '../../ui';
import { useQueryClient } from '@tanstack/react-query';

const ITEMS: Record<GetStartedId, { title: string; action: string }> = {
  project: { title: 'Create your first project', action: 'New Project' },
  inbox: { title: 'Capture something to Inbox', action: 'Open Inbox' },
  today: { title: 'Plan a task for today', action: 'Open Today' },
  agent: { title: 'Connect an AI agent', action: 'Connect' },
  demo: { title: 'Remove the demo project', action: 'Remove' },
};

export function GetStarted({ onPlanToday }: { onPlanToday: () => void }) {
  const onboarding = useOnboarding();
  const patch = usePatchSettings();
  const qc = useQueryClient();
  const [, navigate] = useLocation();
  const { openNewProject } = useAppActions();
  const [removing, setRemoving] = useState(false);
  const [hidden, setHidden] = useState(false);

  const data = onboarding.data;
  const sheet = removing && <RemoveDemo slug={data?.demoSlug ?? null} onClose={() => setRemoving(false)} />;
  if (!data?.getStarted.visible || hidden) return sheet || null;

  const done = new Map(data.getStarted.items.map((i) => [i.id, i.done]));
  const nudge = done.get('project') && !done.get('demo');
  const order = data.getStarted.items.map((i) => i.id);
  const ids = nudge ? (['demo', ...order.filter((id) => id !== 'demo')] as GetStartedId[]) : order;
  const run: Record<GetStartedId, () => void> = {
    project: openNewProject,
    inbox: () => navigate(paths.inbox),
    today: onPlanToday,
    agent: () => navigate(paths.settings('general')),
    demo: () => setRemoving(true),
  };
  const dismiss = () => {
    setHidden(true);
    patch.mutate({ get_started_dismissed_at: new Date().toISOString() }, { onSuccess: () => void qc.invalidateQueries({ queryKey: ['onboarding'] }) });
  };
  const count = data.getStarted.items.filter((i) => i.done).length;

  return (
    <section className="gp-panel home__start" aria-label="Get started">
      <div className="home__planhead">
        <h2 className="gp-panel__title">
          Get started
          <span className="gp-count gp-count--neutral num">
            {count}/{data.getStarted.items.length}
          </span>
        </h2>
        <Button variant="icon" icon="close" label="Dismiss Get started" onClick={dismiss} />
      </div>
      <ul className="home__startlist">
        {ids.map((id) => {
          const isDone = done.get(id) ?? false;
          return (
            <li key={id} className={`home__startrow${isDone ? ' is-done' : ''}`} data-item={id}>
              <span className="home__startcheck">
                <Checkbox checked={isDone} label={ITEMS[id].title} onChange={() => {}} />
              </span>
              <span className="home__starttitle">{ITEMS[id].title}</span>
              {!isDone && <Button variant="secondary" label={ITEMS[id].action} onClick={run[id]} />}
            </li>
          );
        })}
      </ul>
      {sheet}
    </section>
  );
}
