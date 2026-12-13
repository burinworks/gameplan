import { describe, expect, it } from 'vitest';
import { IDLE_ROW, isRow, liveRowMode, type RowMode } from '../src/pane/rowMode';
import { dragPhase } from '../src/pane/useRowDrag';

describe('to-do row mode', () => {
  const linking: RowMode = { kind: 'linking', id: 'a' };

  it('a row is in one mode at a time', () => {
    expect(isRow(linking, 'linking', 'a')).toBe(true);
    expect(isRow(linking, 'renaming', 'a')).toBe(false);
    expect(isRow(linking, 'linking', 'b')).toBe(false);
  });

  it('falls back to idle when its row is gone, so the list is not left locked', () => {
    expect(liveRowMode(linking, () => true)).toBe(linking);
    expect(liveRowMode(linking, () => false)).toBe(IDLE_ROW);
    expect(liveRowMode({ kind: 'renaming', id: 'a' }, (id) => id !== 'a')).toBe(IDLE_ROW);
    expect(liveRowMode(IDLE_ROW, () => false)).toBe(IDLE_ROW);
  });
});

describe('row drag phase', () => {
  it('is one of idle, pressed, pointer or keyboard', () => {
    expect(dragPhase(false, null)).toBe('idle');
    expect(dragPhase(true, null)).toBe('pressed');
    expect(dragPhase(true, { mode: 'pointer' })).toBe('pointer');
    expect(dragPhase(false, { mode: 'keyboard' })).toBe('keyboard');
  });
});
