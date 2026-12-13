import { defineMachine } from './machine.js';
import type { TaskStatus } from './types.js';

export type TaskEvent = 'todo_ticked' | 'todos_completed' | 'todo_unticked' | 'todos_added' | 'last_open_todo_removed' | 'accept' | 'send_back';

export const taskLifecycle = defineMachine<TaskStatus, TaskEvent>({
  name: 'task',
  initial: 'todo',
  transitions: {
    todo: { todo_ticked: 'doing', todos_completed: 'done' },
    doing: { todos_completed: 'done', last_open_todo_removed: 'done' },
    review: { accept: 'done', send_back: 'doing', todo_unticked: 'doing', todos_added: 'doing' },
    done: { todo_unticked: 'doing', todos_added: 'doing' },
    cancelled: {},
  },
});

export interface Routing {
  agent: boolean;
  needsReview: boolean;
}

export function routeTaskStatus(next: TaskStatus, by: Routing): TaskStatus {
  return next === 'done' && by.agent && by.needsReview ? 'review' : next;
}

export function taskStatusAfter(status: TaskStatus, event: TaskEvent, by: Routing): TaskStatus | null {
  const next = taskLifecycle.next(status, event);
  return next === null ? null : routeTaskStatus(next, by);
}

export type TaskPhase = 'open' | 'review' | 'closed';

export const TASK_PHASE: Readonly<Record<TaskStatus, TaskPhase>> = { todo: 'open', doing: 'open', review: 'review', done: 'closed', cancelled: 'closed' };

export const taskPhase = (status: TaskStatus): TaskPhase => TASK_PHASE[status];
export const isTaskClosed = (status: TaskStatus): boolean => TASK_PHASE[status] === 'closed';
export const isTaskOpen = (status: TaskStatus): boolean => TASK_PHASE[status] === 'open';

export const statusesIn = (...phases: TaskPhase[]): TaskStatus[] => (Object.keys(TASK_PHASE) as TaskStatus[]).filter((s) => phases.includes(TASK_PHASE[s]));
export const sqlList = (values: readonly string[]): string => values.map((v) => `'${v}'`).join(', ');

export type InboxState = 'open' | 'triaged' | 'dismissed';
export type InboxEvent = 'triage' | 'dismiss' | 'revert';

export const inboxLifecycle = defineMachine<InboxState, InboxEvent>({
  name: 'inbox item',
  initial: 'open',
  transitions: {
    open: { triage: 'triaged', dismiss: 'dismissed' },
    triaged: { revert: 'open' },
    dismissed: { revert: 'open' },
  },
});

export function inboxState(item: { triagedAt: string | null; archivedAt: string | null }): InboxState {
  return item.archivedAt ? 'dismissed' : item.triagedAt ? 'triaged' : 'open';
}
