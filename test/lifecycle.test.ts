import { describe, expect, it } from 'vitest';
import { inboxLifecycle, inboxState, isTaskClosed, isTaskOpen, routeTaskStatus, statusesIn, taskLifecycle, taskPhase, taskStatusAfter, type Routing, type TaskEvent } from '../src/domain/lifecycle.js';
import { defineMachine, toMermaid } from '../src/domain/machine.js';
import { TASK_STATUS, type TaskStatus } from '../src/domain/types.js';

const YOU: Routing = { agent: false, needsReview: true };
const AGENT: Routing = { agent: true, needsReview: true };
const TRUSTED: Routing = { agent: true, needsReview: false };

function legacy(status: TaskStatus, event: TaskEvent, by: Routing): TaskStatus | null {
  const done: TaskStatus = by.agent && by.needsReview ? 'review' : 'done';
  switch (event) {
    case 'todos_completed':
      if (status !== 'done' && status !== 'cancelled' && status !== 'review') return done;
      return null;
    case 'todo_ticked':
      return status === 'todo' ? 'doing' : null;
    case 'todo_unticked':
    case 'todos_added':
      return status === 'done' || status === 'review' ? 'doing' : null;
    case 'last_open_todo_removed':
      return status === 'doing' ? done : null;
    case 'accept':
      return status === 'review' ? done : null;
    case 'send_back':
      return status === 'review' ? 'doing' : null;
  }
}

describe('machine', () => {
  const light = defineMachine<'red' | 'green', 'go' | 'stop'>({ name: 'light', initial: 'red', transitions: { red: { go: 'green' }, green: { stop: 'red' } } });

  it('lists states and events from the table', () => {
    expect(light.states).toEqual(['red', 'green']);
    expect(light.events).toEqual(['go', 'stop']);
  });

  it('next is null for an event the state does not take; step stays put', () => {
    expect(light.next('red', 'go')).toBe('green');
    expect(light.next('red', 'stop')).toBeNull();
    expect(light.can('red', 'stop')).toBe(false);
    expect(light.step('red', 'stop')).toBe('red');
    expect(light.allowed('green')).toEqual(['stop']);
  });

  it('renders a mermaid diagram', () => {
    expect(toMermaid(light)).toBe('stateDiagram-v2\n  [*] --> red\n  red --> green: go\n  green --> red: stop');
  });
});

describe('task lifecycle', () => {
  it('covers every status', () => {
    expect([...taskLifecycle.states].sort()).toEqual([...TASK_STATUS].sort());
  });

  it('matches the rules the store used before, for every status, event and actor', () => {
    for (const by of [YOU, AGENT, TRUSTED])
      for (const status of TASK_STATUS)
        for (const event of taskLifecycle.events) {
          if (event === 'accept' && by.agent) continue;
          expect(taskStatusAfter(status, event, by), `${status} + ${event}`).toBe(legacy(status, event, by));
        }
  });

  it('a cancelled task never moves on its own', () => {
    expect(taskLifecycle.allowed('cancelled')).toEqual([]);
  });

  it('routes an agent finishing to review only while review is required', () => {
    expect(routeTaskStatus('done', AGENT)).toBe('review');
    expect(routeTaskStatus('done', TRUSTED)).toBe('done');
    expect(routeTaskStatus('done', YOU)).toBe('done');
    expect(routeTaskStatus('doing', AGENT)).toBe('doing');
  });

  it('groups statuses into phases', () => {
    expect(TASK_STATUS.map(taskPhase)).toEqual(['open', 'open', 'review', 'closed', 'closed']);
    expect(statusesIn('open')).toEqual(['todo', 'doing']);
    expect(statusesIn('closed')).toEqual(['done', 'cancelled']);
    expect(isTaskOpen('review')).toBe(false);
    expect(isTaskClosed('review')).toBe(false);
  });
});

describe('inbox lifecycle', () => {
  it('reads the state from the two timestamps', () => {
    expect(inboxState({ triagedAt: null, archivedAt: null })).toBe('open');
    expect(inboxState({ triagedAt: 't', archivedAt: null })).toBe('triaged');
    expect(inboxState({ triagedAt: null, archivedAt: 't' })).toBe('dismissed');
  });

  it('only an open item can be triaged or dismissed', () => {
    expect(inboxLifecycle.allowed('open')).toEqual(['triage', 'dismiss']);
    expect(inboxLifecycle.allowed('triaged')).toEqual(['revert']);
    expect(inboxLifecycle.allowed('dismissed')).toEqual(['revert']);
  });
});
