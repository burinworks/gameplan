import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../api/client';
import { useProject, useSettings } from '../api/hooks';
import type { TaskDetail, Todo } from '../api/types';
import { errorLine } from '../lib/format';
import { isDirty, planTaskSave, valuesOf, type SaveOp, type TaskFormValues } from '../lib/taskSave';
import { Button } from '../ui';
import { depTargets, useAddNew } from './Details';
import { useCloseTask } from './Pane';
import { TaskForm } from './TaskForm';

const enc = encodeURIComponent;

/**
 * Edit task: the New task form, filled in with the task. Nothing is written until Save, which sends only what
 * changed (one task PATCH, a reschedule without cascade, then dependency, link and to-do writes). A refusal shows
 * in the form, which stays open; a retry skips the writes that already landed. Esc or Cancel leaves without saving.
 */
export function EditTask({ task, slug, onDone }: { task: TaskDetail; slug: string; onDone: () => void }) {
  const tree = useProject(slug).data;
  const settings = useSettings();
  const addNew = useAddNew(slug, tree);
  const close = useCloseTask();
  const qc = useQueryClient();
  const [init] = useState(() => valuesOf(task));
  const [values, setValues] = useState<TaskFormValues>(init);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  /** Writes that landed (by op), and ids the engine gave to new to-dos (by form key): a retry repeats neither. */
  const landed = useRef(new Set<string>());
  const idOf = useRef(new Map<string, string>());
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  // Esc cancels (controls that use an Escape themselves stop or prevent it first).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.stopPropagation();
      onDoneRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const dirty = isDirty(init, values);
  const valid = values.title.trim() !== '' && (!values.start || !values.end || values.end >= values.start);
  const taken = new Set(values.deps.map((d) => d.id));
  const blockedBy = new Set(task.blocks.map((b) => b.id));
  const targets = depTargets(tree, { taskId: task.id, milestoneId: values.milestone }, taken).filter((t) => !blockedBy.has(t.id));
  const msColor = tree?.milestones.find((m) => m.id === task.milestone.id)?.color ?? task.milestoneColor;

  const run = async (op: SaveOp): Promise<void> => {
    const id = enc(task.id);
    switch (op.kind) {
      case 'patch':
        return void (await api('PATCH', `/api/tasks/${id}`, op.patch));
      case 'dates':
        return void (await api('POST', `/api/tasks/${id}/reschedule`, { start: op.start, end: op.end, cascade: false }));
      case 'dep-':
        return void (await api('DELETE', `/api/dependencies/${enc(op.depId)}`));
      case 'dep+':
        return void (await api('POST', '/api/dependencies', op.target.kind === 'task' ? { fromTaskId: task.id, taskId: op.target.id } : { fromTaskId: task.id, milestoneId: op.target.id }));
      case 'link-':
        return void (await api('DELETE', `/api/attachments/${enc(op.id)}`));
      case 'link+':
        return void (await api('POST', `/api/tasks/${id}/attachments`, { role: 'context', url: op.url }));
      case 'todo-':
        return void (await api('DELETE', `/api/todos/${enc(op.id)}`));
      case 'todo~':
        return void (await api('PATCH', `/api/todos/${enc(op.id)}`, { title: op.title }));
      case 'todo+': {
        const items = op.items.filter((t) => !idOf.current.has(t.key));
        if (!items.length) return;
        const keys = items.map((t) => t.key);
        const body = items.map((t) => {
          const after = t.after.map((k) => keys.indexOf(k)).filter((i) => i >= 0);
          return after.length ? { title: t.title, after } : { title: t.title };
        });
        const made = await api<Todo[]>('POST', `/api/tasks/${id}/todos`, { todos: body });
        made.forEach((t, i) => idOf.current.set(keys[i]!, t.id));
        return;
      }
      case 'after': {
        const tid = idOf.current.get(op.key) ?? op.key;
        return void (await api('PATCH', `/api/todos/${enc(tid)}`, { after: op.after.map((k) => idOf.current.get(k) ?? k) }));
      }
    }
  };

  const save = async () => {
    if (!dirty || !valid || busy.current) return;
    busy.current = true;
    setError(null);
    try {
      for (const op of planTaskSave(init, values, valuesOf(task))) {
        const key = JSON.stringify(op);
        if (landed.current.has(key)) continue;
        await run(op);
        landed.current.add(key);
      }
      onDone();
    } catch (e) {
      setError(errorLine(e instanceof ApiError ? e : { code: 'internal', message: e instanceof Error ? e.message : String(e) }));
    } finally {
      busy.current = false;
      if (landed.current.size) {
        void qc.invalidateQueries({ queryKey: ['task', task.id] });
        void qc.invalidateQueries({ queryKey: ['project', slug] });
      }
    }
  };

  return (
    <TaskForm
      label="Edit task"
      header={
        <header className="gp-tp__top">
          <span className="gp-tp__crumb">
            <span className="gp-tp__dia" style={{ background: msColor ?? undefined }} aria-hidden="true" />
            <span className="gp-tp__crumb-name" dir="auto">
              {task.milestone.name}
            </span>
          </span>
          <Button variant="icon" icon="close" label="Close" onClick={close} />
        </header>
      }
      slug={slug}
      tree={tree}
      values={values}
      onChange={(p) => setValues((v) => ({ ...v, ...p }))}
      depTargets={targets}
      addArea={addNew.area}
      weekStart={settings.data?.week_start === 'sun' ? 'sun' : 'mon'}
      submitLabel="Save task"
      canSubmit={dirty && valid}
      onSubmit={() => void save()}
      onCancel={onDone}
      error={error}
      autoFocus
      datesRequired={!!(task.start && task.end)}
    />
  );
}
