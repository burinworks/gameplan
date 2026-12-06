import { describe, expect, it } from 'vitest';
import { fitOffset, layoutRect } from '../src/ui/keepInView';

describe('fitOffset', () => {
  it('leaves a panel that fits alone', () => {
    expect(fitOffset({ left: 100, right: 300, top: 50, bottom: 200 }, 1000, 800)).toEqual({ dx: 0, dy: 0 });
  });
  it('pushes a panel cut on the left back in, 8px from the edge', () => {
    expect(fitOffset({ left: -40, right: 120, top: 50, bottom: 200 }, 1000, 800)).toEqual({ dx: 48, dy: 0 });
  });
  it('pulls a panel cut on the right or bottom back in', () => {
    expect(fitOffset({ left: 900, right: 1100, top: 700, bottom: 900 }, 1000, 800)).toEqual({ dx: -108, dy: -108 });
  });
  it('a panel wider than the window keeps its left edge in view', () => {
    expect(fitOffset({ left: -10, right: 1200, top: 0, bottom: 100 }, 1000, 800).dx).toBe(18);
  });
});

describe('layoutRect', () => {
  it('undoes a scale around the transform origin', () => {
    const el = document.createElement('div');
    el.getBoundingClientRect = () => ({ left: 6, top: 50, right: 200, bottom: 147, width: 194, height: 97, x: 6, y: 50, toJSON: () => ({}) });
    el.style.transformOrigin = '200px 0px';
    el.style.transform = 'matrix(0.97, 0, 0, 0.97, 0, 0)';
    document.body.appendChild(el);
    const r = layoutRect(el);
    expect(r.left).toBeCloseTo(0);
    expect(r.right).toBeCloseTo(200);
    expect(r.top).toBeCloseTo(50);
    expect(r.bottom).toBeCloseTo(150);
    el.remove();
  });
});
