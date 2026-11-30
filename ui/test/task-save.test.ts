import { describe, expect, it } from 'vitest';
import { isDirty, planTaskSave, valuesOf, type TaskFormValues } from '../src/lib/taskSave';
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
