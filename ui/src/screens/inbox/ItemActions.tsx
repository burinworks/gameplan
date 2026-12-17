import { useRef, useState } from 'react';
import { useProjects, useSearch } from '../../api/hooks';
import { Field, Popover, Swatch } from '../../ui';

export const MAX_TODO_LINES = 20;

export interface InboxEntry {
  id: string;
  text: string;
  title: string;
  lines: number;
  by: string;
  at: string;
  demo?: boolean;
}

function MilestoneItems({ onPick }: { onPick: (slug: string, milestoneId: string) => void }) {
  const { data = [] } = useProjects('active');
  const groups = data.filter((p) => p.milestones.some((m) => m.status !== 'done'));
  return (
    <>
      {groups.length === 0 && <div className="gp-inbox__none">No open milestones</div>}
      {groups.map((p) => (
        <div key={p.slug} role="group" aria-label={p.name}>
          <div className="gp-inbox__group" dir="auto">
            <Swatch color={p.color} />
            {p.name}
          </div>
          {p.milestones
            .filter((m) => m.status !== 'done')
            .map((m) => (
              <button key={m.id} type="button" role="menuitem" tabIndex={-1} className="gp-menu__item" onClick={() => onPick(p.slug, m.id)}>
                <span dir="auto">{m.name}</span>
              </button>
            ))}
        </div>
      ))}
    </>
  );
}

function TaskItems({ onPick }: { onPick: (taskId: string) => void }) {
  const [q, setQ] = useState('');
  const { data = [] } = useSearch(q, { type: 'task' });
  const hits = data.filter((h) => h.type === 'task');
  return (
    <>
      <Field value={q} onChange={setQ} label="Find a task" placeholder="Search tasks" />
      {q.trim() !== '' && hits.length === 0 && <div className="gp-inbox__none">No matching tasks</div>}
      {hits.map((h) => (
        <button key={h.id} type="button" role="menuitem" tabIndex={-1} className="gp-menu__item gp-inbox__hit" title={h.path} onClick={() => onPick(h.id)}>
          <span dir="auto">{h.title}</span>
          <span className="gp-inbox__path" dir="auto">
            {h.path.split(' › ').slice(0, -1).join(' › ')}
          </span>
        </button>
      ))}
    </>
  );
}

export function ItemActions({
  item,
  onMakeTask,
  onAddTodo,
}: {
  item: InboxEntry;
  onMakeTask: (slug: string, milestoneId: string) => void;
  onAddTodo: (taskId: string) => void;
}) {
  const [open, setOpen] = useState<'task' | 'todo' | null>(null);
  const makeBtn = useRef<HTMLButtonElement>(null);
  const todoBtn = useRef<HTMLButtonElement>(null);
  const toggle = (kind: 'task' | 'todo') => setOpen((o) => (o === kind ? null : kind));
  const pick = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => {
    setOpen(null);
    fn(...a);
  };
  const many = item.lines > 1;

  return (
    <>
      <button ref={makeBtn} type="button" className="gp-btn gp-btn--primary gp-inbox__btn gp-inbox__make" onClick={() => toggle('task')}>
        Make task
      </button>
      <Popover open={open === 'task'} onClose={() => setOpen(null)} anchor={makeBtn} label="Make task in" className="gp-menu gp-inbox__menu">
        <MilestoneItems onPick={pick(onMakeTask)} />
      </Popover>
      {item.lines <= MAX_TODO_LINES && (
        <>
          <button ref={todoBtn} type="button" className="gp-btn gp-btn--quiet gp-inbox__btn gp-inbox__todo" onClick={() => toggle('todo')}>
            {many ? 'Add as to-dos' : 'Add as to-do'}
          </button>
          <Popover open={open === 'todo'} onClose={() => setOpen(null)} anchor={todoBtn} label="Add as to-do to" className="gp-menu gp-inbox__menu">
            <TaskItems onPick={pick(onAddTodo)} />
          </Popover>
        </>
      )}
    </>
  );
}
