import { asWeekStart } from '../../../src/clock';
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { useAddDependency, useCreateTask, useInbox, useProject, useSettings, useTriage, type CreateTaskBody } from '../api/hooks';
import { inboxLines, isMultiline, plainToMd } from '../../../src/domain/inbox-text';
import type { Executor, Priority, ProjectTree } from '../api/types';
import { isTab, paths } from '../app/routes';
import { today } from '../app/today';
import type { FormDep, FormLink, FormTodo, TaskFormValues } from '../lib/taskSave';
import { Button } from '../ui';
import { addDays, defaultTaskStart } from './dates';
import { MilestonePopover } from './MilestonePopover';
import { depTargets, useAddNew } from './Details';
import { setDraftBar } from './draftBar';
import { useCloseTask } from './Pane';
import { TaskForm } from './TaskForm';
import './task-pane.css';

function MilestoneFirst({ slug, tree, onCreated }: { slug: string; tree: ProjectTree | undefined; onCreated: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLDivElement>(null);
  return (
    <section className="gp-tp__first" aria-label="Create a milestone first">
      <div className="gp-tp__first-head">
        <span className="gp-tp__first-dia" aria-hidden="true" />
        <div>
          <h3 className="gp-tp__h">Create a milestone first</h3>
          <p className="gp-tp__first-text">Every task belongs to a milestone. Name the first one and pick its due date, then add the task.</p>
        </div>
      </div>
      <div className="gp-tp__first-actions" ref={btn}>
        <Button variant="primary" label="New milestone…" onClick={() => setOpen(true)} />
      </div>
      {open && btn.current && (
        <MilestonePopover
          slug={slug}
          tree={tree}
          anchor={btn.current}
          onClose={() => setOpen(false)}
          onCreated={(id) => {
            setOpen(false);
            onCreated(id);
          }}
        />
      )}
    </section>
  );
}

const MAX_CHIPS = 5;
const CHIP_CHARS = 60;

export function NewTask({ slug, milestoneId, title: initialTitle, inboxId }: { slug: string; milestoneId?: string; title?: string; inboxId?: string }) {
  const tree = useProject(slug).data;
  const close = useCloseTask();
  const [loc, navigate] = useLocation();
  const create = useCreateTask();
  const addDep = useAddDependency();
  const busy = useRef(false);
  const triage = useTriage();
  const addNew = useAddNew(slug, tree);

  const [title, setTitle] = useState(initialTitle ?? '');
  const [milestone, setMilestone] = useState<string | null>(milestoneId ?? null);
  const [area, setArea] = useState('');
  const [picked, setPicked] = useState<{ start: string; end: string } | null>(null);
  const [pickedLen, setLen] = useState<number | null>(null);
  const [priority, setPriority] = useState<Priority | null>(null);
  const [executor, setExecutor] = useState<Executor | null>(null);
  const [deps, setDeps] = useState<FormDep[]>([]);
  const [description, setDescription] = useState('');
  const [todos, setTodos] = useState<FormTodo[]>([]);
  const [links, setLinks] = useState<FormLink[]>([]);
  const settings = useSettings();
  const len = pickedLen ?? settings.data?.default_task_days ?? 1;
  const inbox = useInbox();
  const item = inboxId ? inbox.data?.items.find((i) => i.id === inboxId) : undefined;
  const multi = !!item && isMultiline(item.text);
  const seeded = useRef(false);
  useEffect(() => {
    if (!item || !multi || seeded.current) return;
    seeded.current = true;
    setDescription((d) => d || plainToMd(item.text));
  }, [item, multi]);
  const chips = multi ? inboxLines(item.text).slice(0, MAX_CHIPS).map((l) => l.trim()) : [];

  const ms = milestone ?? tree?.milestones[0]?.id ?? '';
  const auto = defaultTaskStart(tree?.milestones.find((m) => m.id === ms)?.start, today());
  const start = picked?.start ?? auto;
  const end = picked?.end ?? addDays(auto, len - 1);
  const valid = title.trim() !== '' && ms !== '' && end >= start;

  const noMilestone = !!tree && tree.milestones.length === 0 && !milestone;
  useEffect(() => {
    setDraftBar(noMilestone ? null : { start, end, milestoneId: ms || undefined });
  }, [start, end, ms, noMilestone]);
  useEffect(() => () => setDraftBar(null), []);

  const weekStart = asWeekStart(settings.data?.week_start);
  const chosen = deps.filter((d) => !(d.kind === 'milestone' && d.id === ms));
  const targets = depTargets(tree, { milestoneId: ms }, new Set(chosen.map((d) => d.id)));

  const values: TaskFormValues = {
    title,
    milestone: ms,
    area,
    start,
    end,
    priority: priority ?? tree?.project.defaultPriority ?? 'p2',
    executor: executor ?? tree?.project.defaultExecutor ?? 'manual',
    deps: chosen,
    description,
    links,
    todos,
  };
  const onChange = (p: Partial<TaskFormValues>) => {
    if (p.title !== undefined) setTitle(p.title);
    if (p.milestone !== undefined) setMilestone(p.milestone);
    if (p.area !== undefined) setArea(p.area);
    if (p.start !== undefined || p.end !== undefined) setPicked({ start: p.start ?? start, end: p.end ?? end });
    if (p.priority !== undefined) setPriority(p.priority);
    if (p.executor !== undefined) setExecutor(p.executor);
    if (p.deps !== undefined) setDeps(p.deps);
    if (p.description !== undefined) setDescription(p.description);
    if (p.links !== undefined) setLinks(p.links);
    if (p.todos !== undefined) setTodos(p.todos);
  };

  const submit = () => {
    if (!valid || busy.current) return;
    busy.current = true;
    const release = { onSettled: () => void (busy.current = false) };
    const body: CreateTaskBody = { title: title.trim(), start, end };
    if (area) body.area = area;
    if (description.trim()) body.description = description;
    if (priority) body.priority = priority;
    if (executor) body.executor = executor;
    const items = todos.map((t) => t.title.trim()).filter(Boolean).map((t) => ({ title: t }));
    if (items.length) body.todos = items;
    const taskDeps = chosen.filter((d) => d.kind === 'task').map((d) => d.id);
    const msDeps = chosen.filter((d) => d.kind === 'milestone').map((d) => d.id);
    if (taskDeps.length) body.after = taskDeps;
    if (links.length) body.links = links.map((l) => ({ url: l.url }));
    const tab = loc.split('/')[3];
    const open = (id: string) => {
      for (const m of msDeps) addDep.mutate({ fromTaskId: id, milestoneId: m });
      navigate(paths.task(slug, id, isTab(tab) ? tab : 'timeline'), { replace: true });
    };
    if (inboxId) triage.mutate({ id: inboxId, to: { as: 'task', milestoneId: ms, task: body } }, { ...release, onSuccess: (r) => r.created && open(r.created.id) });
    else create.mutate({ milestoneId: ms, body }, { ...release, onSuccess: (t) => open(t.id) });
  };

  return (
    <TaskForm
      label="New task"
      header={
        <header className="gp-tp__top">
          <h2 className="gp-tp__h2">New task</h2>
          <Button variant="icon" icon="close" label="Close" onClick={close} />
        </header>
      }
      slug={slug}
      tree={tree}
      values={values}
      onChange={onChange}
      depTargets={targets}
      onLength={(n) => (picked ? setPicked({ start, end: addDays(start, n - 1) }) : setLen(n))}
      addArea={addNew.area}
      weekStart={weekStart}
      submitLabel="Create task"
      canSubmit={valid}
      onSubmit={submit}
      onCancel={close}
      autoFocus
      titlePlaceholder={multi ? 'Pick a title' : undefined}
      belowTitle={
        chips.length > 0 ? (
          <div className="gp-tp__picks">
            {chips.map((line, i) => (
              <button key={i} type="button" className="gp-tp__pick" dir="auto" title={line} onClick={() => setTitle(line)}>
                {line.length > CHIP_CHARS ? `${line.slice(0, CHIP_CHARS)}…` : line}
              </button>
            ))}
          </div>
        ) : undefined
      }
      body={noMilestone ? <MilestoneFirst slug={slug} tree={tree} onCreated={setMilestone} /> : undefined}
    />
  );
}
