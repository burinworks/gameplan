import { describe, expect, it } from 'vitest';
import { suggestedRange } from '../src/pane/dates';

describe('suggestedRange', () => {
  const T = '2026-12-10';
  it('starts today for a first milestone', () => {
    expect(suggestedRange([], T)).toEqual({ start: '2026-12-10', due: '2026-12-24' });
  });
  it('starts the day after the last due date', () => {
    expect(suggestedRange([null, '2026-12-20', '2026-12-12'], T)).toEqual({ start: '2026-12-21', due: '2027-01-03' });
  });
  it('never suggests an empty range when everything is overdue', () => {
    expect(suggestedRange(['2026-01-01'], T)).toEqual({ start: '2026-12-10', due: '2026-12-11' });
  });
  it('moves the suggested start before an earlier picked due date, and keeps a picked start', () => {
    expect(suggestedRange(['2026-12-20'], T, { due: '2026-12-15' })).toEqual({ start: '2026-12-14', due: '2026-12-15' });
    expect(suggestedRange([], T, { start: '2026-12-15', due: '2026-12-15' })).toEqual({ start: '2026-12-15', due: '2026-12-15' });
  });
});
