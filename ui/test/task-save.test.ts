import { describe, expect, it } from 'vitest';
import { adoptTodos, isDirty, planTaskSave, valuesOf, type FormTodo, type TaskFormValues } from '../src/lib/taskSave';
import { taskDetail, todo } from './fixtures/pane';

const base = () => valuesOf(taskDetail({ todos: [todo({ id: 'd1', title: 'One' }), todo({ id: 'd2', title: 'Two', ord: 1, after: ['d1'] })] }));
const edit = (v: TaskFormValues, p: Partial<TaskFormValues>) => ({ ...v, ...p });

describe('planTaskSave', () => {
  it('nothing changed: nothing to send, not dirty', () => {
    const v = base();
    expect(planTaskSave(v, v, v)).toEqual([]);
    expect(isDirty(v, v)).toBe(false);
  });

  it('attribute changes go in one patch; dates in one reschedule', () => {
    const v = base();
    const cur = edit(v, { title: ' New ', priority: 'p1', area: 'Frontend', start: '2026-11-21', end: '2026-11-26' });
    expect(planTaskSave(v, cur, v)).toEqual([
      { kind: 'patch', patch: { title: 'New', area: 'Frontend', priority: 'p1' } },
      { kind: 'dates', start: '2026-11-21', end: '2026-11-26' },
    ]);
  });

  it('a field the engine already has (a landed write, or an agent with the same value) is not sent again', () => {
    const v = base();
    const cur = edit(v, { title: 'New', priority: 'p1' });
    expect(planTaskSave(v, cur, edit(v, { title: 'New' }))).toEqual([{ kind: 'patch', patch: { priority: 'p1' } }]);
  });

  it('removing a to-do drops it from the others without a separate after write', () => {
    const v = base();
    const cur = edit(v, { todos: [{ ...v.todos[1]!, after: [] }] });
    expect(planTaskSave(v, cur, v)).toEqual([{ kind: 'todo-', id: 'd1' }]);
  });

  it('new to-dos: one add; an after on a saved to-do is set once they exist', () => {
    const v = base();
    const cur = edit(v, { todos: [...v.todos, { key: 'n1', title: 'Three', after: ['d2'] }, { key: 'n2', title: 'Four', after: ['n1'] }, { key: 'n3', title: '  ', after: [] }] });
    expect(planTaskSave(v, cur, v)).toEqual([
      {
        kind: 'todo+',
        items: [
          { key: 'n1', title: 'Three', after: [] },
          { key: 'n2', title: 'Four', after: ['n1'] },
        ],
      },
      { kind: 'after', key: 'n1', after: ['d2'] },
    ]);
  });
});

describe('adoptTodos', () => {
  const fresh: FormTodo = { key: 'k1', title: 'Three', after: ['d1'] };
  const idOf = new Map([['k1', 'd3']]);
  const landed = () => {
    const v = base();
    const cur = edit(v, { todos: [...v.todos, fresh, { key: 'k2', title: 'Four', after: ['k1'] }] });
    return { init: adoptTodos(v, idOf, [fresh]), cur: adoptTodos(cur, idOf) };
  };
  const live = (title = 'Three') => edit(base(), { todos: [...base().todos, { key: 'd3', id: 'd3', title, after: ['d1'] }] });

  it('a to-do the engine already made gets its id, and what waits for it points at that id', () => {
    const { init, cur } = landed();
    expect(init.todos.at(-1)).toEqual({ key: 'd3', id: 'd3', title: 'Three', after: ['d1'] });
    expect(cur.todos.at(-2)).toEqual({ key: 'd3', id: 'd3', title: 'Three', after: ['d1'] });
    expect(cur.todos.at(-1)).toEqual({ key: 'k2', title: 'Four', after: ['d3'] });
  });

  it('renaming or removing it before the retry is sent, not dropped', () => {
    const { init, cur } = landed();
    const renamed = edit(cur, { todos: cur.todos.map((t) => (t.key === 'd3' ? { ...t, title: 'Third' } : t)) });
    expect(planTaskSave(init, renamed, live())).toContainEqual({ kind: 'todo~', id: 'd3', title: 'Third' });
    const removed = edit(cur, { todos: cur.todos.filter((t) => t.key !== 'd3') });
    expect(planTaskSave(init, removed, live())).toContainEqual({ kind: 'todo-', id: 'd3' });
  });

  it('it is not created a second time', () => {
    const { init, cur } = landed();
    const plus = planTaskSave(init, cur, live()).filter((o) => o.kind === 'todo+');
    expect(plus).toEqual([{ kind: 'todo+', items: [{ key: 'k2', title: 'Four', after: [] }] }]);
  });
});
