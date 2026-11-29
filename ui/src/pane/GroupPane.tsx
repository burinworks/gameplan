import { useRef, useState, type CSSProperties } from 'react';
import { useArchivedView, useCreateTask, useProject, useSettings, useUpdateMilestone } from '../api/hooks';
import { highlight } from '../api/live';
import type { ProjectTree, TreeMilestone, TreeTask } from '../api/types';
import { today as todayStr } from '../app/today';
import { fmtDate, fmtDayDate } from '../lib/format';
import { requestCentre } from '../timeline/focus';
import { Button, ColourPicker, DateField, Field, Segmented, Select } from '../ui';
import { addDays } from './dates';
import { useCloseTask, usePaneNav } from './Pane';
import './group-pane.css';

/** The "No area" bucket of area grouping (same id as the timeline's). */
export const NO_AREA = 'no-area';

export interface GroupInfo {
  kind: 'milestone' | 'area';
  id: string;
  name: string;
  color: string;
  /** Dates line: milestone start (or its tasks' start) → due (or its tasks' end); an area's task span. */
  start: string | null;
  end: string | null;
  /** The milestone's own start, for the quick-task default (`max(start, today)`). */
  milestoneStart?: string | null;
  due?: string | null;
  done: number;
  total: number;
  pct: number;
}

export interface QuickTaskInput {
  title: string;
  milestoneId: string;
  start: string;
  end: string;
  after: string[];
  area?: string;
}

type Len = '1' | '7' | '14';
const LENGTHS: { value: Len; label: string }[] = [
  { value: '1', label: '1d' },
  { value: '7', label: '7d' },
  { value: '14', label: '14d' },
];

const maxDate = (a: string, b: string): string => (a > b ? a : b);
const risky = (t: TreeTask): boolean => t.health === 'late' || t.health === 'conflict';

function Pencil() {
  return (
    <svg className="gp-icon" width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" />
      <path d="m13.5 6.5 4 4" />
    </svg>
  );
}

function Marker({ kind, color, size }: { kind: 'milestone' | 'area'; color: string; size: 'sm' | 'lg' }) {
  return <span className={`gp-gp__mark gp-gp__mark--${kind} gp-gp__mark--${size}`} style={{ background: color }} aria-hidden="true" />;
}

/**
 * A milestone or an area in the right-hand pane: dates and progress, its tasks (a click centres and opens one)
 * and a quick-task form that creates a placeholder task after a chosen task.
 */
export function GroupPane({
  group,
  tasks,
  colourOf,
  milestones = [],
  today = todayStr(),
  weekStart = 'mon',
  readOnly = false,
  onFocusTask,
  onQuickTask,
  onEdit,
  onClose,
}: {
  group: GroupInfo;
  tasks: TreeTask[];
  /** Swatch colour of a task row (its area colour, else its milestone colour). */
  colourOf: (t: TreeTask) => string;
  /** Open milestones an area's quick task can go to (first = default). */
  milestones?: { id: string; name: string; color: string; start: string | null }[];
  today?: string;
  weekStart?: 'mon' | 'sun';
  readOnly?: boolean;
  onFocusTask: (taskId: string) => void;
  onQuickTask: (input: QuickTaskInput) => Promise<{ id: string } | void>;
  onEdit?: (patch: { name: string; start: string | null; due: string | null; color: string }) => Promise<unknown> | void;
  onClose: () => void;
}) {
  const label = group.kind === 'milestone' ? 'Milestone' : 'Area';
  const [editing, setEditing] = useState<null | { name: string; start: string; due: string; color: string }>(null);

  // Quick task
  const [title, setTitle] = useState('');
  const [depChoice, setDepChoice] = useState<string | null>(null); // null = default (the task ending last)
  const [len, setLen] = useState<Len>('1');
  const [msChoice, setMsChoice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const latest = tasks.reduce<TreeTask | undefined>((best, t) => (t.end && (!best?.end || t.end >= best.end) ? t : best), undefined);
  const depId = depChoice ?? latest?.id ?? '';
  const dep = tasks.find((t) => t.id === depId);
  const msId = group.kind === 'milestone' ? group.id : (msChoice ?? milestones[0]?.id ?? '');
  const msStart = group.kind === 'milestone' ? group.milestoneStart : milestones.find((m) => m.id === msId)?.start;
  const start = dep?.end ? addDays(dep.end, 1) : group.kind === 'milestone' && msStart ? maxDate(msStart, today) : today;
  const end = addDays(start, Number(len) - 1);
  const canAdd = title.trim() !== '' && msId !== '' && !busy;

  const submit = async () => {
    if (!canAdd) return;
    setBusy(true);
    try {
      const body: QuickTaskInput = { title: title.trim(), milestoneId: msId, start, end, after: dep ? [dep.id] : [] };
      if (group.kind === 'area' && group.id !== NO_AREA) body.area = group.name;
      await onQuickTask(body);
      setTitle('');
    } catch {
      /* the shared error line shows the message; keep the title for another try */
    } finally {
      setBusy(false);
      input.current?.focus();
    }
  };

  const saveEdit = async () => {
    if (!editing || !onEdit) return setEditing(null);
    const name = editing.name.trim();
    if (!name) return;
    try {
      await onEdit({ name, start: editing.start || null, due: editing.due || null, color: editing.color });
      setEditing(null);
    } catch {
      /* stays in edit mode; the error line says why */
    }
  };

  return (
    <section className="gp-gp" aria-label={`${label} ${group.name}`}>
      <div className="gp-gp__head">
        <span className="gp-gp__kind">{label}</span>
        {group.kind === 'milestone' && onEdit && !readOnly &&
          (editing ? (
            <Button variant="quiet" label="Done" onClick={() => void saveEdit()} />
          ) : (
            <button
              type="button"
              className="gp-gp__edit"
              aria-label="Edit milestone"
              onClick={() => setEditing({ name: group.name, start: group.milestoneStart ?? '', due: group.due ?? '', color: group.color })}
            >
              <Pencil />
            </button>
          ))}
        <Button variant="icon" icon="close" label="Close" onClick={onClose} />
      </div>

      {editing ? (
        <div className="gp-gp__editor">
          <Field label="Milestone name" value={editing.name} onChange={(v) => setEditing({ ...editing, name: v })} onEnter={() => void saveEdit()} autoFocus />
          <div className="gp-gp__grid">
            <span className="gp-gp__lbl">Start</span>
            <DateField label="Start" value={editing.start} onChange={(v) => setEditing({ ...editing, start: v })} weekStart={weekStart} />
            <span className="gp-gp__lbl">Due</span>
            <DateField label="Due" value={editing.due} onChange={(v) => setEditing({ ...editing, due: v })} weekStart={weekStart} />
            <span className="gp-gp__lbl">Colour</span>
            <ColourPicker label="Milestone colour" caption="Milestone colour" value={editing.color} onChange={(c) => setEditing({ ...editing, color: c })} />
          </div>
        </div>
      ) : (
        <div className="gp-gp__title">
          <Marker kind={group.kind} color={group.color} size="lg" />
          <h2 className="gp-gp__name" dir="auto">
            {group.name}
          </h2>
        </div>
      )}

      <div className="gp-gp__progress">
        <div className="gp-gp__dates num">
          <span>
            {group.start ? fmtDayDate(group.start, today) : '—'} → {group.end ? fmtDayDate(group.end, today) : '—'}
          </span>
          <span>{`${group.done} of ${group.total} ${group.total === 1 ? 'task' : 'tasks'} · ${group.pct}%`}</span>
        </div>
        <div className="gp-gp__line" style={{ '--line-color': group.color } as CSSProperties}>
          <span style={{ width: `${Math.min(100, Math.max(0, group.pct))}%` }} />
        </div>
      </div>

      <section className="gp-gp__section" aria-label="Tasks">
        <div className="gp-gp__sechead">
          <h3 className="gp-gp__h">Tasks</h3>
          <span className="gp-gp__count num">{tasks.length}</span>
        </div>
        {tasks.map((t) => (
          <button key={t.id} type="button" className="gp-gp__task" onClick={() => onFocusTask(t.id)}>
            <span className="gp-gp__swatch" style={{ background: colourOf(t) }} aria-hidden="true" />
            <span className="gp-gp__ttl" dir="auto">
              {t.title}
            </span>
            {risky(t) && <span className="gp-gp__risk" role="img" aria-label="At risk" />}
            <span className="gp-gp__meta num">{t.progress.pct}%</span>
            <span className="gp-gp__meta gp-gp__end num">{t.end ? fmtDate(t.end, today) : '—'}</span>
          </button>
        ))}
      </section>

      {!readOnly && (
        <section className="gp-gp__section" aria-label="Quick task">
          <div className="gp-gp__sechead">
            <h3 className="gp-gp__h">Quick task</h3>
          </div>
          <div className="gp-gp__quick">
            <Field label="Task name" placeholder="Task name" value={title} onChange={setTitle} onEnter={() => void submit()} inputRef={input} autoFocus compact />
            <div className="gp-gp__grid">
              {group.kind === 'area' && (
                <>
                  <span className="gp-gp__lbl">Milestone</span>
                  <Select label="Milestone" value={msId} onChange={setMsChoice} options={milestones.map((m) => ({ value: m.id, label: m.name, diamond: m.color }))} />
                </>
              )}
              <span className="gp-gp__lbl">Depends on</span>
              <Select
                label="Depends on"
                value={depId}
                onChange={setDepChoice}
                options={[{ value: '', label: 'None' }, ...tasks.map((t) => ({ value: t.id, label: t.title, swatch: colourOf(t) }))]}
              />
              <span className="gp-gp__lbl">Length</span>
              <Segmented label="Length" options={LENGTHS} value={len} onChange={setLen} />
              <span className="gp-gp__lbl">Dates</span>
              <span className="gp-gp__val num">
                {fmtDayDate(start, today)} → {fmtDayDate(end, today)}
              </span>
            </div>
            <div className="gp-gp__actions">
              <Button variant="primary" label="Add task" onClick={() => void submit()} disabled={!canAdd} />
            </div>
          </div>
        </section>
      )}
    </section>
  );
}

function areaColourFn(tree: ProjectTree): (a: { id: string; color: string | null }) => string {
  const slot = new Map(tree.project.areas.map((a, i) => [a.id, i]));
  return (a) => a.color ?? `var(--gp-p${((slot.get(a.id) ?? 0) % 8) + 1})`;
}

function groupOf(tree: ProjectTree, kind: 'milestone' | 'area', id: string): { info: GroupInfo; tasks: TreeTask[] } | null {
  if (kind === 'milestone') {
    const m = tree.milestones.find((x) => x.id === id);
    if (!m) return null;
    return {
      info: {
        kind,
        id,
        name: m.name,
        color: m.color ?? 'var(--gp-accent)',
        start: m.start ?? m.span.start,
        end: m.due ?? m.span.end,
        milestoneStart: m.start,
        due: m.due,
        done: m.tasksDone,
        total: m.tasksTotal,
        pct: m.taskPct,
      },
      tasks: m.tasks,
    };
  }
  const area = tree.project.areas.find((a) => a.id === id);
  if (!area && id !== NO_AREA) return null;
  const tasks = tree.milestones.flatMap((m) => m.tasks).filter((t) => (t.area?.id ?? NO_AREA) === id);
  const live = tasks.filter((t) => t.status !== 'cancelled');
  const done = live.filter((t) => t.status === 'done').length;
  const starts = tasks.map((t) => t.start ?? t.end).filter((d): d is string => !!d);
  const ends = tasks.map((t) => t.end ?? t.start).filter((d): d is string => !!d);
  return {
    info: {
      kind,
      id,
      name: area?.name ?? 'No area',
      color: area ? areaColourFn(tree)(area) : 'var(--gp-text3)',
      start: starts.length ? starts.reduce((a, b) => (a < b ? a : b)) : null,
      end: ends.length ? ends.reduce((a, b) => (a > b ? a : b)) : null,
      done,
      total: live.length,
      pct: live.length ? Math.round((done / live.length) * 100) : 0,
    },
    tasks,
  };
}

/** Pane entry for `?milestone=<id>` / `?area=<id>`: loads the project tree and wires the group pane to the app. */
export function GroupPaneRoute({ slug, kind, id }: { slug: string; kind: 'milestone' | 'area'; id: string }) {
  const tree = useProject(slug).data;
  const settings = useSettings();
  const close = useCloseTask();
  const { openTask } = usePaneNav();
  const create = useCreateTask();
  const update = useUpdateMilestone();
  const archivedView = useArchivedView();
  if (!tree) return null;
  const found = groupOf(tree, kind, id);
  if (!found) return null;
  const areaColour = areaColourFn(tree);
  const msColour = new Map(tree.milestones.map((m: TreeMilestone) => [m.id, m.color ?? 'var(--gp-accent)']));
  const colourOf = (t: TreeTask): string => (t.area ? areaColour(t.area) : (msColour.get(t.milestoneId) ?? 'var(--gp-accent)'));
  const open = tree.milestones.filter((m) => m.status !== 'done').map((m) => ({ id: m.id, name: m.name, color: m.color ?? 'var(--gp-accent)', start: m.start }));
  return (
    <GroupPane
      group={found.info}
      tasks={found.tasks}
      colourOf={colourOf}
      milestones={open}
      weekStart={settings.data?.week_start === 'sun' ? 'sun' : 'mon'}
      readOnly={archivedView || !!tree.project.archivedAt}
      onClose={close}
      onFocusTask={(taskId) => {
        requestCentre(taskId);
        openTask(slug, taskId);
      }}
      onQuickTask={async ({ milestoneId, after, ...rest }) => {
        const body = { ...rest, ...(after.length ? { after } : {}) };
        const t = await create.mutateAsync({ milestoneId, body });
        highlight(t.id);
        return t;
      }}
      onEdit={kind === 'milestone' ? (patch) => update.mutateAsync({ id, patch }) : undefined}
    />
  );
}
