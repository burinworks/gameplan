import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useLocation } from 'wouter';
import { ApiError } from '../api/client';
import { useArchive, useProject, useRestore, useTask, useUpdateTask } from '../api/hooks';
import type { TaskDetail } from '../api/types';
import { paths } from '../app/routes';
import { today } from '../app/today';
import { executorLabel, fmtDayDate, fmtLate, statusLabel } from '../lib/format';
import { Button, Chip, Icon, Tooltip } from '../ui';
import { toast } from '../ui/toast';
import { areaOptions, DepChips, PRIORITIES, ReadRow } from './Details';
import { EditTask } from './EditTask';
import { ExecutionLog } from './ExecutionLog';
import { PaneIcon } from './icons';
import { AddLinkField, LinkChips, Links } from './Links';
import { mdToHtml } from './markdown';
import { useCloseTask, useDropTask, usePaneNav } from './Pane';
import { ReviewBar } from './ReviewBar';
import { Todos } from './Todos';
import './task-pane.css';

type Tab = 'details' | 'todos' | 'log';

function reviewInfo(t: TaskDetail): { by: string; at: string } {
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

const inField = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el?.tagName && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};

function TaskBody({
  task,
  slug,
  readOnly,
  onArchived,
  tab,
  setTab,
  onEdit,
  outsideProject,
}: {
  task: TaskDetail;
  slug: string;
  readOnly: boolean;
  onArchived: () => void;
  tab: Tab;
  setTab: (t: Tab) => void;
  onEdit: () => void;
  outsideProject: boolean;
}) {
  const [, navigate] = useLocation();
  const close = useCloseTask();
  const tree = useProject(slug, readOnly ? { archived: true } : {}).data;
  const update = useUpdateTask();
  const archive = useArchive();
  const onEditRef = useRef(onEdit);
  onEditRef.current = onEdit;

  useEffect(() => {
    if (readOnly) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.key === 'e' || e.key === 'E') && !e.shiftKey && !inField(e.target)) {
        e.preventDefault();
        onEditRef.current();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [readOnly]);

  const { start, end } = task;
  const colorOf = (id: string) => tree?.milestones.find((m) => m.id === id || m.tasks.some((t) => t.id === id))?.color;
  const depends = task.dependsOn.map((d) => ({ key: d.depId, kind: d.kind, id: d.id, title: d.title, bad: d.bad, color: colorOf(d.id) }));
  const blocks = task.blocks.map((b) => ({ key: b.depId, kind: b.kind, id: b.id, title: b.title, bad: b.bad, color: colorOf(b.id) }));
  const showBlocks = blocks.length > 0;

  const todos = task.todos;
  const doneCount = todos.filter((t) => t.done).length;
  const pct = todos.length ? Math.round((doneCount / todos.length) * 100) : 0;
  const inReview = task.status === 'review';
  const review = inReview && !readOnly ? reviewInfo(task) : null;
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
          {outsideProject && (
            <button type="button" className="gp-tp__open" onClick={() => navigate(paths.task(slug, task.id, 'timeline'))}>
              Open in timeline
            </button>
          )}
          {!readOnly && (
            <Tooltip label="Edit (E)">
              <button type="button" className="gp-tp__edit" aria-label="Edit task" onClick={onEdit}>
                <PaneIcon name="pencil" />
              </button>
            </Tooltip>
          )}
          <Button variant="icon" icon="close" label="Close" onClick={() => close()} />
        </div>
      </header>
      <h2 className="gp-tp__name" dir="auto">
        {task.title}
      </h2>
      <div className="gp-tp__status">
        <Chip tone={tone} dot>
          {statusLabel(task.status)}
        </Chip>
        {task.health === 'late' && task.daysLate ? <Chip tone="risk">{fmtLate(task.daysLate)}</Chip> : null}
        <Tooltip label={task.important ? 'Important' : 'Mark as important'}>
          <button
            type="button"
            className={`gp-tp__star${task.important ? ' is-on' : ''}`}
            aria-label="Important"
            aria-pressed={task.important}
            disabled={readOnly}
            onClick={() => update.mutate({ id: task.id, patch: { important: !task.important } })}
          >
            <Icon name="star" size={14} />
          </button>
        </Tooltip>
      </div>

      {review && <ReviewBar taskId={task.id} by={review.by} at={review.at} />}

      <Tabs tab={tab} onTab={setTab} todos={todos.length ? `${doneCount}/${todos.length}` : ''} log={task.log.length} />

      {tab === 'details' && (
        <div className="gp-tp__panel" role="tabpanel" id="gp-tp-panel-details" aria-labelledby="gp-tp-tab-details">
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

          {task.description || task.context.length ? (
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
                  <div className={`gp-tp__bar-fill${inReview ? ' is-review' : ''}`} style={{ transform: `scaleX(${pct / 100})` }} />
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

export function TaskPane({
  taskId,
  slug,
  readOnly = false,
  initialTab = 'details',
  outsideProject = false,
}: {
  taskId: string;
  slug: string;
  readOnly?: boolean;
  initialTab?: Tab;
  outsideProject?: boolean;
}) {
  const q = useTask(taskId, readOnly ? { archived: true } : {});
  const restore = useRestore();
  const close = useCloseTask();
  const { openTask } = usePaneNav();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [editing, setEditing] = useState(false);
  useEffect(() => setEditing(false), [taskId]);
  const drop = useDropTask();
  const missing = q.isError && q.error instanceof ApiError && q.error.code === 'not_found';
  useEffect(() => {
    if (outsideProject && missing) drop();
  }, [outsideProject, missing]);

  if (editing && !readOnly && q.data) return <EditTask key={taskId} task={q.data} slug={slug} onDone={() => setEditing(false)} />;

  return (
    <section className="gp-tp" aria-label="Task">
      {q.data ? (
        <TaskBody task={q.data} slug={slug} readOnly={readOnly} tab={tab} setTab={setTab} outsideProject={outsideProject} onEdit={() => setEditing(true)} onArchived={() => {
            toast({
              message: 'Task archived',
              action: {
                label: 'Undo',
                onClick: () => {
                  restore.mutate({ entity: 'task', id: taskId });
                  openTask(slug, taskId);
                },
              },
            });
            close();
          }} />
      ) : q.isError ? (
        <>
          <header className="gp-tp__top">
            <span />
            <Button variant="icon" icon="close" label="Close" onClick={() => close()} />
          </header>
          <p className="gp-tp__empty">Task not found</p>
        </>
      ) : null}
    </section>
  );
}
