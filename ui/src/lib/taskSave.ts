import type { Executor, Priority, TaskDetail } from '../api/types';

let seq = 0;
export const newKey = (prefix: string) => `${prefix}:${++seq}`;

export interface FormDep {
  key: string;
  kind: 'task' | 'milestone';
  id: string;
  title: string;
  color?: string | null;
  bad?: boolean;
}

export interface FormLink {
  key: string;
  id?: string;
  url: string;
  label?: string | null;
}

export interface FormTodo {
  key: string;
  id?: string;
  title: string;
  after: string[];
}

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
  | { kind: 'todo+'; items: { key: string; title: string; after: string[] }[] }
  | { kind: 'after'; key: string; after: string[] };

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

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

  for (const d of init.deps) {
    if (cur.deps.some((x) => x.id === d.id)) continue;
    const l = live.deps.find((x) => x.id === d.id);
    if (l) ops.push({ kind: 'dep-', depId: l.key });
  }
  for (const d of cur.deps) if (!init.deps.some((x) => x.id === d.id) && !live.deps.some((x) => x.id === d.id)) ops.push({ kind: 'dep+', target: { kind: d.kind, id: d.id } });

  for (const l of init.links) if (l.id && !cur.links.some((x) => x.id === l.id) && live.links.some((x) => x.id === l.id)) ops.push({ kind: 'link-', id: l.id });
  for (const l of cur.links) if (!l.id && !live.links.some((x) => x.url === l.url)) ops.push({ kind: 'link+', key: l.key, url: l.url });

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

export type SavePhase = 'editing' | 'saving';

export function adoptTodos(v: TaskFormValues, idOf: ReadonlyMap<string, string>, landed: readonly FormTodo[] = []): TaskFormValues {
  const to = (k: string) => idOf.get(k) ?? k;
  const have = new Set(v.todos.map((t) => t.key));
  const todos = [...v.todos, ...landed.filter((t) => !have.has(t.key))].map((t) => (idOf.has(t.key) ? { ...t, key: to(t.key), id: to(t.key), after: t.after.map(to) } : { ...t, after: t.after.map(to) }));
  return { ...v, todos };
}

export function isDirty(init: TaskFormValues, cur: TaskFormValues): boolean {
  const norm = (v: TaskFormValues) =>
    JSON.stringify({ ...v, title: v.title.trim(), description: v.description.trim() ? v.description : '', deps: v.deps.map((d) => d.id), links: v.links.map((l) => l.id ?? l.url), todos: v.todos.filter((t) => t.title.trim()).map((t) => [t.key, t.title.trim(), t.after]) });
  return norm(init) !== norm(cur);
}
