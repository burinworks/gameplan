import type { Executor, Priority, TaskDetail } from '../api/types';

let seq = 0;
/** A key for a form row that is not saved yet. */
export const newKey = (prefix: string) => `${prefix}:${++seq}`;

/** A dependency chip of the task form. `key` is the dependency id for a saved one. */
export interface FormDep {
  key: string;
  kind: 'task' | 'milestone';
  id: string;
  title: string;
  color?: string | null;
  bad?: boolean;
}

/** A context link of the task form. `id` is the attachment id for a saved one. */
export interface FormLink {
  key: string;
  id?: string;
  url: string;
  label?: string | null;
}

/** A to-do of the task form. `id` is set for a saved one (then `key === id`); `after` holds keys. */
export interface FormTodo {
  key: string;
  id?: string;
  title: string;
  after: string[];
}

/** Everything the task form edits. Create and edit share it. */
export interface TaskFormValues {
  title: string;
  milestone: string;
  area: string;
  start: string;
  end: string;
  priority: Priority;
  executor: Executor;
  deps: FormDep[];
  description: string;
  links: FormLink[];
  todos: FormTodo[];
}

/** The form's starting values for an existing task. */
export function valuesOf(t: TaskDetail): TaskFormValues {
  return {
    title: t.title,
    milestone: t.milestone.id,
    area: t.area?.name ?? '',
    start: t.start ?? '',
    end: t.end ?? '',
    priority: t.priority,
    executor: t.executor,
    deps: t.dependsOn.map((d) => ({ key: d.depId, kind: d.kind, id: d.id, title: d.title, bad: d.bad })),
    description: t.description ?? '',
    links: t.context.map((a) => ({ key: a.id, id: a.id, url: a.url, label: a.title })),
    todos: [...t.todos].sort((a, b) => a.ord - b.ord).map((d) => ({ key: d.id, id: d.id, title: d.title, after: [...(d.after ?? [])] })),
  };
}

export type SaveOp =
  | { kind: 'patch'; patch: Record<string, unknown> }
  | { kind: 'dates'; start: string; end: string }
  | { kind: 'dep-'; depId: string }
  | { kind: 'dep+'; target: { kind: 'task' | 'milestone'; id: string } }
  | { kind: 'link-'; id: string }
  | { kind: 'link+'; key: string; url: string }
  | { kind: 'todo-'; id: string }
  | { kind: 'todo~'; id: string; title: string }
  /** New to-dos in one request; `after` here only points at other new ones (as keys). */
  | { kind: 'todo+'; items: { key: string; title: string; after: string[] }[] }
  /** Sets a to-do's `after` (keys: saved ids, or keys of to-dos added by `todo+`). */
  | { kind: 'after'; key: string; after: string[] };

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * What a Save has to send, in order. A field goes out only when the user changed it (`cur` ≠ `init`) and the engine
 * does not have it already (`cur` ≠ `live`), so an agent's change to an untouched field is kept and a retry after a
 * partial failure does not repeat what landed. Empty to-do rows count as removed.
 */
export function planTaskSave(init: TaskFormValues, cur: TaskFormValues, live: TaskFormValues): SaveOp[] {
  const ops: SaveOp[] = [];
  const changed = <K extends keyof TaskFormValues>(k: K, norm: (v: TaskFormValues[K]) => unknown = (v) => v) => {
    const c = norm(cur[k]);
    return c !== norm(init[k]) && c !== norm(live[k]);
  };

  const patch: Record<string, unknown> = {};
  if (changed('title', (v) => v.trim()) && cur.title.trim()) patch.title = cur.title.trim();
  if (changed('description', (v) => (v.trim() ? v : ''))) patch.description = cur.description.trim() ? cur.description : null;
  if (changed('milestone')) patch.milestoneId = cur.milestone;
  if (changed('area')) patch.area = cur.area || null;
  if (changed('priority')) patch.priority = cur.priority;
  if (changed('executor')) patch.executor = cur.executor;
  if (Object.keys(patch).length) ops.push({ kind: 'patch', patch });

  const span = (v: TaskFormValues) => `${v.start}/${v.end}`;
  if (cur.start && cur.end && span(cur) !== span(init) && span(cur) !== span(live)) ops.push({ kind: 'dates', start: cur.start, end: cur.end });

  // Dependencies, by target.
  for (const d of init.deps) {
    if (cur.deps.some((x) => x.id === d.id)) continue;
    const l = live.deps.find((x) => x.id === d.id);
    if (l) ops.push({ kind: 'dep-', depId: l.key });
  }
  for (const d of cur.deps) if (!init.deps.some((x) => x.id === d.id) && !live.deps.some((x) => x.id === d.id)) ops.push({ kind: 'dep+', target: { kind: d.kind, id: d.id } });

  // Context links: saved ones by id, new ones by address.
  for (const l of init.links) if (l.id && !cur.links.some((x) => x.id === l.id) && live.links.some((x) => x.id === l.id)) ops.push({ kind: 'link-', id: l.id });
  for (const l of cur.links) if (!l.id && !live.links.some((x) => x.url === l.url)) ops.push({ kind: 'link+', key: l.key, url: l.url });

  // To-dos.
  const kept = cur.todos.filter((t) => t.title.trim());
  const keptKeys = new Set(kept.map((t) => t.key));
  const removed = new Set(init.todos.filter((t) => t.id && !keptKeys.has(t.key)).map((t) => t.id!));
  for (const id of removed) if (live.todos.some((x) => x.id === id)) ops.push({ kind: 'todo-', id });
  for (const t of kept) {
    if (!t.id) continue;
    const i = init.todos.find((x) => x.id === t.id);
    const l = live.todos.find((x) => x.id === t.id);
    if (!l) continue;
    const title = t.title.trim();
    if (title !== (i?.title ?? '') && title !== l.title) ops.push({ kind: 'todo~', id: t.id, title });
  }
  const fresh = kept.filter((t) => !t.id);
  const freshKeys = new Set(fresh.map((t) => t.key));
  const afterOf = (t: FormTodo) => t.after.filter((k) => keptKeys.has(k) && !removed.has(k));
  if (fresh.length) ops.push({ kind: 'todo+', items: fresh.map((t) => ({ key: t.key, title: t.title.trim(), after: afterOf(t).filter((k) => freshKeys.has(k)) })) });
  for (const t of kept) {
    const after = afterOf(t);
    if (!t.id) {
      if (after.some((k) => !freshKeys.has(k))) ops.push({ kind: 'after', key: t.key, after });
      continue;
    }
    const i = init.todos.find((x) => x.id === t.id);
    const l = live.todos.find((x) => x.id === t.id);
    if (!l) continue;
    const before = (i?.after ?? []).filter((k) => !removed.has(k));
    if (!sameSet(after, before) && !sameSet(after, l.after.filter((k) => !removed.has(k)))) ops.push({ kind: 'after', key: t.key, after });
  }
  return ops;
}

/** True when the form differs from where it started (Save is enabled). */
export function isDirty(init: TaskFormValues, cur: TaskFormValues): boolean {
  const norm = (v: TaskFormValues) =>
    JSON.stringify({ ...v, title: v.title.trim(), description: v.description.trim() ? v.description : '', deps: v.deps.map((d) => d.id), links: v.links.map((l) => l.id ?? l.url), todos: v.todos.filter((t) => t.title.trim()).map((t) => [t.key, t.title.trim(), t.after]) });
  return norm(init) !== norm(cur);
}
