import { describe, expect, it } from 'vitest';
import { afterForSlot, arrange, firstBlockedStage, todoLevels, todoStages } from '../src/lib/todoStages';

const t = (id: string, after: string[] = []) => ({ id, after });

describe('todoLevels', () => {
  it('no dependencies: everything is level 0', () => {
    expect(Object.fromEntries(todoLevels([t('a'), t('b')]))).toEqual({ a: 0, b: 0 });
  });

  it('level = the longest chain of after', () => {
    const todos = [t('a'), t('b', ['a']), t('c', ['a']), t('d', ['b', 'a']), t('e', ['c', 'd'])];
    expect(Object.fromEntries(todoLevels(todos))).toEqual({ a: 0, b: 1, c: 1, d: 2, e: 3 });
  });

  it('ignores ids that are not in the list (a removed to-do) and survives a cycle', () => {
    expect(Object.fromEntries(todoLevels([t('a', ['gone']), t('b', ['a'])]))).toEqual({ a: 0, b: 1 });
    const lv = todoLevels([t('a', ['b']), t('b', ['a'])]);
    expect([...lv.keys()].sort()).toEqual(['a', 'b']);
  });
});

describe('todoStages', () => {
  it('groups by level, top to bottom, keeping the given order inside a stage', () => {
    const todos = [t('d', ['a']), t('a'), t('c', ['b']), t('b')];
    expect(todoStages(todos).map((s) => s.map((x) => x.id))).toEqual([
      ['a', 'b'],
      ['d', 'c'],
    ]);
  });

  it('a to-do whose dependencies are not "all of the previous stage" still sits at its level', () => {
    const todos = [t('a'), t('b'), t('c', ['a']), t('d', ['c'])];
    expect(todoStages(todos).map((s) => s.map((x) => x.id))).toEqual([['a', 'b'], ['c'], ['d']]);
  });
});

describe('moving across stages', () => {
  const stages = [['a', 'b'], ['c'], ['d']];

  it('stage 0 means no dependencies; stage k means all of stage k − 1; the new stage depends on the last one', () => {
    expect(afterForSlot(stages, 'c', 0)).toEqual([]);
    expect(afterForSlot(stages, 'b', 1)).toEqual(['a']);
    expect(afterForSlot(stages, 'a', 2)).toEqual(['c']);
    expect(afterForSlot(stages, 'b', 3)).toEqual(['d']);
  });

  it('arrange moves the id into the slot and drops a stage it leaves empty', () => {
    expect(arrange(stages, 'b', { block: 1, index: 1 })).toEqual([['a'], ['c', 'b'], ['d']]);
    expect(arrange(stages, 'c', { block: 0, index: 0 })).toEqual([['c', 'a', 'b'], ['d']]);
    expect(arrange(stages, 'b', { block: 3, index: 0 })).toEqual([['a'], ['c'], ['d'], ['b']]);
    expect(arrange(stages, 'c', { block: 1, index: 0 }, { keepEmpty: true })).toEqual([['a', 'b'], ['c'], ['d']]);
  });

  it('a to-do cannot go to or below the stage of a to-do that waits for it', () => {
    const todos = [t('a'), t('b'), t('c', ['a']), t('d', ['c'])];
    const levels = todoLevels(todos);
    expect(firstBlockedStage(todos, levels, 'a')).toBe(1);
    expect(firstBlockedStage(todos, levels, 'c')).toBe(2);
    expect(firstBlockedStage(todos, levels, 'b')).toBe(Infinity);
    expect(firstBlockedStage(todos, levels, 'd')).toBe(Infinity);
  });
});
