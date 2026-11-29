import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useAddDependency, useArchive, useAttach, useProject, useRemoveDependency, useReschedule, useRestore, useSettings, useTask, useUpdateTask } from '../api/hooks';
import type { TaskDetail } from '../api/types';
import { today } from '../app/today';
import { useDraft } from '../lib/draft';
import { executorLabel, fmtDayDate, fmtLate, statusLabel } from '../lib/format';
import { Button, Chip, DateField, Icon, Segmented, Select, Undo } from '../ui';
import { addDays, lengthDays } from './dates';
import { areaOptions, depItems, depTargets, DepChips, EXECUTORS, LengthPicker, milestoneOptions, PRIORITIES, ReadRow, Row, TitleField, useAddNew } from './Details';
import { ExecutionLog } from './ExecutionLog';
import { forgetJustCreated, wasJustCreated } from './justCreated';
import { PaneIcon } from './icons';
import { AddLink, AddLinkField, LinkChips, Links } from './Links';
import { mdToHtml } from './markdown';
import { MilestonePopover } from './MilestonePopover';
import { useCloseTask } from './Pane';
import { ReviewBar } from './ReviewBar';
import { RichText } from './RichText';
import { Todos } from './Todos';
import './task-pane.css';

type Tab = 'details' | 'todos' | 'log';

function reviewInfo(t: TaskDetail): { by: string; at: string } {
  // Newest first: the event that put the task into review (a status change, or the task created in review).
  const e = t.events.find((x) => (x.after as { status?: string } | null)?.status === 'review');
  return { by: e?.actor ?? 'Agent', at: e?.at ?? t.updatedAt };
}

function Tabs({ tab, onTab, todos, log }: { tab: Tab; onTab: (t: Tab) => void; todos: string; log: number }) {
  const tabs: { id: Tab; label: string; count?: string }[] = [
    { id: 'details', label: 'Details' },
    { id: 'todos', label: 'To-dos', count: todos },
    { id: 'log', label: 'Execution log', count: log ? String(log) : '' },
  ];
  const move = (e: KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = tabs[(i + d + tabs.length) % tabs.length]!;
    onTab(next.id);
    document.getElementById(`gp-tp-tab-${next.id}`)?.focus();
  };
  return (
    <div className="gp-tp__tabs" role="tablist" aria-label="Task sections">
      {tabs.map((t, i) => (
        <button
          key={t.id}
          id={`gp-tp-tab-${t.id}`}
          type="button"
          role="tab"
          className="gp-tp__tab"
          aria-selected={tab === t.id}
          aria-controls={`gp-tp-panel-${t.id}`}
          tabIndex={tab === t.id ? 0 : -1}
          onClick={() => onTab(t.id)}
          onKeyDown={(e) => move(e, i)}
        >
          {t.label}
          {t.count ? <span className="gp-tp__tab-count num">{t.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export { markJustCreated } from './justCreated';

const inField = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el?.tagName && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};

function TaskBody({ task, slug, readOnly, onArchived, initialEditing }: { task: TaskDetail; slug: string; readOnly: boolean; onArchived: () => void; initialEditing: boolean }) {
  const close = useCloseTask();
  const tree = useProject(slug, readOnly ? { archived: true } : {}).data;
  const settings = useSettings();
  const update = useUpdateTask();
  const resched = useReschedule();
  const attach = useAttach();
  const addDep = useAddDependency();
  const rmDep = useRemoveDependency();
  const archive = useArchive();
  const addNew = useAddNew(slug, tree);
  const [tab, setTab] = useState<Tab>('details');
  const [editingState, setEditing] = useState(initialEditing);
  const editing = editingState && !readOnly;
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const tabRef = useRef(tab);
  tabRef.current = tab;
  /** Edit mode lives on the Details tab: the pencil and `E` go there from the other tabs. */
  const startEditing = () => {
    setTab('details');
    setEditing(true);
  };

  // `e` toggles edit mode (focus outside a field); Esc leaves edit mode before the app closes the pane. A document
  // listener runs after the pane's own handlers (which stop or prevent the Escapes they use) and before the app's
  // window listener.
  useEffect(() => {
    if (readOnly) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape' && editingRef.current) {
        e.stopPropagation();
        setEditing(false);
      } else if ((e.key === 'e' || e.key === 'E') && !e.shiftKey && !inField(e.target)) {
        e.preventDefault();
        if (tabRef.current !== 'details') startEditing();
        else setEditing((v) => !v);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [readOnly]);

  const title = useDraft(task.title, (v) => (v.trim() ? update.mutateAsync({ id: task.id, patch: { title: v.trim() } }) : undefined));
  const desc = useDraft(task.description ?? '', (v) => update.mutateAsync({ id: task.id, patch: { description: v.trim() ? v : null } }));

  const { start, end } = task;
  // Moving the start moves the whole task (the length is kept); the end only changes the length.
  const setStart = (v: string) => {
    if (v === start) return;
    const e = start && end ? addDays(v, lengthDays(start, end) - 1) : (end ?? v);
    resched.mutate({ id: task.id, start: v, end: e });
  };
  const setEnd = (v: string) => {
    const s = start ?? v;
    if (v < s || v === end) return;
    resched.mutate({ id: task.id, start: s, end: v });
  };
  const setLength = (n: number) => {
    const s = start ?? addDays(today(), 1);
    const e = addDays(s, n - 1);
    if (s === start && e === end) return;
    resched.mutate({ id: task.id, start: s, end: e });
  };

  // Depends on: other tasks of the project and milestones being done (never this task's own milestone: a loop).
  const taken = new Set(task.dependsOn.map((d) => d.id));
  const blockedBy = new Set(task.blocks.map((b) => b.id));
  const targets = depTargets(tree, { taskId: task.id, milestoneId: task.milestone.id }, taken).filter((t) => !blockedBy.has(t.id));
  const colorOf = (id: string) => tree?.milestones.find((m) => m.id === id || m.tasks.some((t) => t.id === id))?.color;
  const depends = task.dependsOn.map((d) => ({ key: d.depId, kind: d.kind, id: d.id, title: d.title, bad: d.bad, color: colorOf(d.id) }));
  // Blocks: tasks that wait for this one. Editable here too: removing deletes their dependency, "+" adds one.
  const blockTargets = depTargets(tree, { taskId: task.id, milestoneId: task.milestone.id }, blockedBy).filter((t) => t.kind === 'task' && !taken.has(t.id));
  const blocks = task.blocks.map((b) => ({ key: b.depId, kind: b.kind, id: b.id, title: b.title, bad: b.bad, color: colorOf(b.id) }));
  const showDeps = depends.length > 0 || targets.length > 0;
  const showBlocks = blocks.length > 0; // empty: added from the other task's Depends on

  const todos = task.todos;
  const doneCount = todos.filter((t) => t.done).length;
  const pct = todos.length ? Math.round((doneCount / todos.length) * 100) : 0;
  const inReview = task.status === 'review';
  const review = inReview && !readOnly ? reviewInfo(task) : null;
  const weekStart = settings.data?.week_start === 'sun' ? 'sun' : 'mon';
  const tone = inReview ? 'review' : task.health === 'late' || task.health === 'conflict' ? 'risk' : task.health === 'done' ? 'ok' : 'neutral';
  const now = today();
  const msColor = tree?.milestones.find((m) => m.id === task.milestone.id)?.color ?? task.milestoneColor;
  const areas = areaOptions(tree?.project.areas ?? []);
  const areaSwatch = areas.find((o) => o.value === task.area?.name)?.swatch;

  return (
    <>
      <header className="gp-tp__top">
        <span className="gp-tp__crumb">
          <span className="gp-tp__dia" style={{ background: msColor ?? undefined }} aria-hidden="true" />
          <span className="gp-tp__crumb-name" dir="auto">
            {task.milestone.name}
          </span>
        </span>
        <div className="gp-tp__top-actions">
          {!readOnly &&
            (editing ? (
              <Button variant="quiet" label="Done" className="gp-tp__done" onClick={() => setEditing(false)} />
            ) : (
              <button type="button" className="gp-tp__edit" aria-label="Edit task" title="Edit (E)" onClick={startEditing}>
                <PaneIcon name="pencil" />
              </button>
            ))}
          <Button variant="icon" icon="close" label="Close" onClick={close} />
        </div>
      </header>
      {editing ? (
        <TitleField
          value={title.value}
          onChange={title.set}
          onFocus={title.bind.onFocus}
          onBlur={title.bind.onBlur}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (!e.shiftKey) {
                title.bind.onKeyDown(e);
                (e.target as HTMLTextAreaElement).blur();
              }
            } else if (e.key === 'Escape') title.bind.onKeyDown(e);
          }}
        />
      ) : (
        <h2 className="gp-tp__name" dir="auto">
          {task.title}
        </h2>
      )}
      <div className="gp-tp__status">
        <Chip tone={tone} dot>
          {statusLabel(task.status)}
        </Chip>
        {task.health === 'late' && task.daysLate ? <Chip tone="risk">{fmtLate(task.daysLate)}</Chip> : null}
        <button
          type="button"
          className={`gp-tp__star${task.important ? ' is-on' : ''}`}
          aria-label="Important"
          title={task.important ? 'Important' : 'Mark as important'}
          aria-pressed={task.important}
          disabled={readOnly}
          onClick={() => update.mutate({ id: task.id, patch: { important: !task.important } })}
        >
          <Icon name="star" size={14} />
        </button>
      </div>

      {review && <ReviewBar taskId={task.id} by={review.by} at={review.at} />}

      <Tabs tab={tab} onTab={setTab} todos={todos.length ? `${doneCount}/${todos.length}` : ''} log={task.log.length} />

      {tab === 'details' && (
        <div className="gp-tp__panel" role="tabpanel" id="gp-tp-panel-details" aria-labelledby="gp-tp-tab-details">
          {editing ? (
            <section className="gp-tp__grid" aria-label="Attributes">
              <Row label="Milestone">
                <Select
                  label="Milestone"
                  value={task.milestone.id}
                  onChange={(v) => v !== task.milestone.id && update.mutate({ id: task.id, patch: { milestoneId: v } })}
                  options={milestoneOptions(tree)}
                  addPopover={({ anchor, close, select }) => <MilestonePopover slug={slug} tree={tree} anchor={anchor} onClose={close} onCreated={select} />}
                />
              </Row>
              <Row label="Area">
                <Select
                  label="Area"
                  value={task.area?.name ?? ''}
                  onChange={(v) => v !== (task.area?.name ?? '') && update.mutate({ id: task.id, patch: { area: v || null } })}
                  options={areas}
                  onAdd={addNew.area}
                  addPlaceholder="New area name"
                />
              </Row>
              <Row label="Start">
                <DateField label="Start" value={start ?? ''} onChange={setStart} weekStart={weekStart} />
              </Row>
              <Row label="End">
                <DateField label="End" value={end ?? ''} onChange={setEnd} min={start ?? undefined} weekStart={weekStart} />
              </Row>
              <Row label="Length">
                <LengthPicker value={start && end ? lengthDays(start, end) : null} onChange={setLength} />
              </Row>
              <Row label="Priority">
                <Segmented label="Priority" options={PRIORITIES} value={task.priority} onChange={(p) => update.mutate({ id: task.id, patch: { priority: p } })} />
              </Row>
              <Row label="Done by">
                <Segmented label="Done by" options={EXECUTORS} value={task.executor} onChange={(x) => update.mutate({ id: task.id, patch: { executor: x } })} />
              </Row>
              {showDeps && (
                <Row label="Depends on" top>
                  <DepChips
                    deps={depends}
                    onRemove={(k) => rmDep.mutate(k)}
                    addLabel="Add dependency"
                    items={depItems(targets, (t) => addDep.mutate(t.kind === 'task' ? { fromTaskId: task.id, taskId: t.id } : { fromTaskId: task.id, milestoneId: t.id }))}
                  />
                </Row>
              )}
              {showBlocks && (
                <Row label="Blocks" top>
                  <DepChips
                    deps={blocks}
                    onRemove={(k) => rmDep.mutate(k)}
                    addLabel="Add a task this blocks"
                    items={depItems(blockTargets, (t) => addDep.mutate({ fromTaskId: t.id, taskId: task.id }))}
                  />
                </Row>
              )}
            </section>
          ) : (
            <section aria-label="Attributes">
              <dl className="gp-tp__grid gp-tp__grid--read">
                <ReadRow label="Milestone">
                  <span className="gp-tp__dia" style={{ background: msColor ?? undefined }} aria-hidden="true" />
                  <span dir="auto">{task.milestone.name}</span>
                </ReadRow>
                <ReadRow label="Area">
                  {task.area && <span className="gp-tp__swatch" style={{ background: areaSwatch }} aria-hidden="true" />}
                  <span dir="auto">{task.area?.name ?? 'None'}</span>
                </ReadRow>
                <ReadRow label="Start">
                  <span className="num">{start ? fmtDayDate(start, now) : 'Not set'}</span>
                </ReadRow>
                <ReadRow label="End">
                  <span className="num">{end ? fmtDayDate(end, now) : 'Not set'}</span>
                </ReadRow>
                <ReadRow label="Priority">{PRIORITIES.find((p) => p.value === task.priority)?.label}</ReadRow>
                <ReadRow label="Done by">{executorLabel(task.executor)}</ReadRow>
                {depends.length > 0 && (
                  <ReadRow label="Depends on">
                    <DepChips deps={depends} />
                  </ReadRow>
                )}
                {showBlocks && (
                  <ReadRow label="Blocks">
                    <DepChips deps={blocks} />
                  </ReadRow>
                )}
              </dl>
            </section>
          )}

          {editing ? (
            <section className="gp-tp__sec" aria-label="Context">
              <h3 className="gp-tp__h">Context</h3>
              <RichText label="Description" placeholder="What is this about? Links, notes, constraints…" value={desc.value} onChange={desc.set} onFocus={desc.bind.onFocus} onBlur={desc.bind.onBlur} onKeyDown={(e) => e.key === 'Escape' && desc.bind.onKeyDown(e)} />
              {task.context.length > 0 && <Links items={task.context} editable noun="Link" label="Context links" />}
              <div className="gp-tp__links">
                <AddLink onAdd={(url) => attach.mutate({ taskId: task.id, role: 'context', url })} />
              </div>
            </section>
          ) : task.description || task.context.length ? (
            <section className="gp-tp__sec" aria-label="Context">
              <h3 className="gp-tp__h">Context</h3>
              {task.description && <div className="gp-tp__ctx" dir="auto" dangerouslySetInnerHTML={{ __html: mdToHtml(task.description) }} />}
              {task.context.length > 0 && <LinkChips items={task.context} />}
            </section>
          ) : null}

          <section className="gp-tp__sec" aria-label="Deliverables">
            <div className="gp-tp__hrow">
              <h3 className="gp-tp__h">Deliverables</h3>
              <span className="gp-tp__count num">{task.deliverables.length || ''}</span>
            </div>
            {task.deliverables.length ? (
              <Links items={task.deliverables} editable={!readOnly} noun="Deliverable" label="Deliverables" />
            ) : (
              <p className="gp-tp__empty">Commits, pull requests and files land here when the work ships.</p>
            )}
            {!readOnly && <AddLinkField taskId={task.id} role="deliverable" placeholder="Add a link, commit or PR…" />}
          </section>

          {!readOnly && (
            <footer className="gp-tp__foot">
              <Button variant="quiet" icon="archive" label="Archive task" onClick={() => archive.mutate({ entity: 'task', id: task.id }, { onSuccess: onArchived })} />
            </footer>
          )}
        </div>
      )}

      {tab === 'todos' && (
        <div className="gp-tp__panel" role="tabpanel" id="gp-tp-panel-todos" aria-labelledby="gp-tp-tab-todos">
          <section className="gp-tp__sec" aria-label="To-do">
            {todos.length > 0 && (
              <div className="gp-tp__progress">
                <div className="gp-tp__bar" role="progressbar" aria-label="To-do progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                  <div className={`gp-tp__bar-fill${inReview ? ' is-review' : ''}`} style={{ width: `${pct}%` }} />
                </div>
                <span className="gp-tp__count num">{`${doneCount} / ${todos.length}`}</span>
              </div>
            )}
            <Todos taskId={task.id} todos={todos} tone={inReview ? 'review' : 'ok'} readOnly={readOnly} />
          </section>
        </div>
      )}

      {tab === 'log' && (
        <div className="gp-tp__panel" role="tabpanel" id="gp-tp-panel-log" aria-labelledby="gp-tp-tab-log">
          <ExecutionLog taskId={task.id} log={task.log} readOnly={readOnly} />
        </div>
      )}
    </>
  );
}

/**
 * The task pane. Opens read-only; the pencil (or `e`) switches to edit mode, which is on right after a create.
 * `readOnly` (an archived project): reads with `?archived=1`, no Edit, and to-dos, log and deliverables stay as they are.
 */
export function TaskPane({ taskId, slug, readOnly = false }: { taskId: string; slug: string; readOnly?: boolean }) {
  const q = useTask(taskId, readOnly ? { archived: true } : {});
  const restore = useRestore();
  const close = useCloseTask();
  const [archived, setArchived] = useState(false);
  const [initialEditing] = useState(() => wasJustCreated(taskId));
  useEffect(() => {
    forgetJustCreated(taskId);
  }, [taskId]);

  return (
    <section className="gp-tp" aria-label="Task">
      {archived ? (
        <Undo
          message="Task archived"
          onUndo={() => restore.mutate({ entity: 'task', id: taskId }, { onSuccess: () => setArchived(false) })}
          onExpire={close}
        />
      ) : q.data ? (
        <TaskBody task={q.data} slug={slug} readOnly={readOnly} initialEditing={initialEditing} onArchived={() => setArchived(true)} />
      ) : q.isError ? (
        <>
          <header className="gp-tp__top">
            <span />
            <Button variant="icon" icon="close" label="Close" onClick={close} />
          </header>
          <p className="gp-tp__empty">Task not found</p>
        </>
      ) : null}
    </section>
  );
}
