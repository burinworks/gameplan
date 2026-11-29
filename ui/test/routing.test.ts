import { describe, expect, it } from 'vitest';
import { collapseLinks, roundedPath, routeLink } from '../src/lib/timeline';

describe('routeLink', () => {
  it('forward link runs its vertical next to the successor', () => {
    const r = routeLink({ x2: 100, y: 20 }, { x1: 160, y: 60 }, 40, 24);
    expect(r.pts).toEqual([[100, 20], [152, 20], [152, 60], [158, 60]]);
    expect(r.head).toBe('right');
  });
  it('arrows into one task share a trunk', () => {
    const p1 = routeLink({ x2: 100, y: 20 }, { x1: 160, y: 60 }, 40, 24).pts;
    const p2 = routeLink({ x2: 80, y: 100 }, { x1: 160, y: 60 }, 40, 24).pts;
    expect(p1[1]![0]).toBe(152);
    expect(p2[1]![0]).toBe(152);
  });
  it('same row forward is a straight line', () => {
    expect(routeLink({ x2: 100, y: 20 }, { x1: 160, y: 20 }, 40, 24).pts).toEqual([[100, 20], [158, 20]]);
  });
  it('backward link drops to the gap line and enters the top edge', () => {
    const r = routeLink({ x2: 200, y: 20 }, { x1: 150, y: 60 }, 40, 24);
    expect(r.pts).toEqual([[200, 20], [206, 20], [206, 40], [160, 40], [160, 48]]);
    expect(r.head).toBe('down');
  });
  it('successor above enters the bottom edge', () => {
    const r = routeLink({ x2: 200, y: 60 }, { x1: 150, y: 20 }, 40, 24);
    expect(r.head).toBe('up');
    expect(r.pts[2]![1]).toBe(40);
    expect(r.pts.length).toBeLessThanOrEqual(5);
  });
});

describe('roundedPath', () => {
  it('rounds corners', () => {
    expect(roundedPath([[0, 0], [10, 0], [10, 10]], 4)).toBe('M0 0 L6 0 Q10 0 10 4 L10 10');
  });
  it('limits the radius to half the shorter segment', () => {
    expect(roundedPath([[0, 0], [10, 0], [10, 4]], 4)).toBe('M0 0 L8 0 Q10 0 10 2 L10 4');
  });
});

describe('collapseLinks', () => {
  const groupOf = new Map([['A', 'G'], ['B', 'G'], ['X', 'H']]);
  const anchorOf = (g: string) => `row:${g}`;
  const l = (fromId: string, toId: string, bad = false) => ({ fromId, toId, bad });
  it('drops links inside a collapsed group', () => {
    expect(collapseLinks([l('A', 'B')], groupOf, new Set(['G']), anchorOf)).toEqual([]);
  });
  it('moves a hidden endpoint to the group row', () => {
    expect(collapseLinks([l('X', 'A')], groupOf, new Set(['G']), anchorOf)).toEqual([l('X', 'row:G')]);
  });
  it('merges duplicates and keeps bad', () => {
    const out = collapseLinks([l('X', 'A'), l('X', 'B', true)], groupOf, new Set(['G']), anchorOf);
    expect(out).toEqual([l('X', 'row:G', true)]);
  });
  it('leaves links alone when nothing is collapsed', () => {
    expect(collapseLinks([l('X', 'A')], groupOf, new Set(), anchorOf)).toEqual([l('X', 'A')]);
  });
});
