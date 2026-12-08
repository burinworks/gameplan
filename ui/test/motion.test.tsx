import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MOTION, skipNextExit, useDeferredClose, useLeavingList, usePresence } from '../src/ui/motion';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('usePresence', () => {
  it('keeps the node for the exit', () => {
    const { result, rerender } = renderHook(({ open }) => usePresence(open, 160), { initialProps: { open: true } });
    expect(result.current).toMatchObject({ mounted: true, state: 'open' });
    rerender({ open: false });
    expect(result.current).toMatchObject({ mounted: true, state: 'closing' });
    act(() => void vi.advanceTimersByTime(160));
    expect(result.current.mounted).toBe(false);
  });

  it('starts unmounted when closed', () => {
    const { result } = renderHook(() => usePresence(false, 160));
    expect(result.current.mounted).toBe(false);
  });

  it('reopens during the exit', () => {
    const { result, rerender } = renderHook(({ open }) => usePresence(open, 160), { initialProps: { open: true } });
    rerender({ open: false });
    act(() => void vi.advanceTimersByTime(50));
    rerender({ open: true });
    expect(result.current).toMatchObject({ mounted: true, state: 'open' });
    act(() => void vi.advanceTimersByTime(200));
    expect(result.current).toMatchObject({ mounted: true, state: 'open' });
  });

  it('end() drops a closing node at once', () => {
    const { result, rerender } = renderHook(({ open }) => usePresence(open, 160), { initialProps: { open: true } });
    rerender({ open: false });
    act(() => result.current.end());
    expect(result.current.mounted).toBe(false);
  });

  it('skipNextExit unmounts at once, once', () => {
    const { result, rerender } = renderHook(({ open }) => usePresence(open, 160), { initialProps: { open: true } });
    skipNextExit();
    rerender({ open: false });
    expect(result.current.mounted).toBe(false);
    act(() => void vi.advanceTimersByTime(0));
    rerender({ open: true });
    rerender({ open: false });
    expect(result.current).toMatchObject({ mounted: true, state: 'closing' });
  });

  it('a skip nothing used expires after the event', () => {
    const { result, rerender } = renderHook(({ open }) => usePresence(open, 160), { initialProps: { open: true } });
    skipNextExit();
    act(() => void vi.advanceTimersByTime(0));
    rerender({ open: false });
    expect(result.current).toMatchObject({ mounted: true, state: 'closing' });
  });

  it('one skip covers every close in the same event', () => {
    const { result, rerender } = renderHook(({ open }) => [usePresence(open, 160), usePresence(open, 160)], { initialProps: { open: true } });
    skipNextExit();
    rerender({ open: false });
    expect(result.current[0]!.mounted).toBe(false);
    expect(result.current[1]!.mounted).toBe(false);
  });
});

describe('useDeferredClose', () => {
  it('calls onClose once after the exit', () => {
    const onClose = vi.fn();
    const { result } = renderHook(() => useDeferredClose(onClose, 160));
    act(() => result.current.close());
    expect(result.current.closing).toBe(true);
    act(() => result.current.close());
    expect(onClose).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(160));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('useLeavingList', () => {
  type It = { id: string };
  const key = (t: It) => t.id;
  const ids = (r: { item: It; state: string }[]) => r.map((x) => `${x.item.id}:${x.state}`);

  it('marks nothing new on mount', () => {
    const { result } = renderHook(() => useLeavingList([{ id: 'a' }, { id: 'b' }], key, 280));
    expect(ids(result.current)).toEqual(['a:open', 'b:open']);
  });

  it('an added row is new until the list changes again', () => {
    const { result, rerender } = renderHook(({ items }) => useLeavingList(items, key, 280), { initialProps: { items: [{ id: 'a' }] } });
    rerender({ items: [{ id: 'n' }, { id: 'a' }] });
    expect(ids(result.current)).toEqual(['n:new', 'a:open']);
    rerender({ items: [{ id: 'n' }, { id: 'a' }] });
    expect(ids(result.current)).toEqual(['n:new', 'a:open']);
    rerender({ items: [{ id: 'm' }, { id: 'n' }, { id: 'a' }] });
    expect(ids(result.current)).toEqual(['m:new', 'n:open', 'a:open']);
  });

  it('nothing is new until the list is ready', () => {
    const { result, rerender } = renderHook(({ items, ready }) => useLeavingList(items, key, 280, ready), {
      initialProps: { items: [] as It[], ready: false },
    });
    rerender({ items: [{ id: 'a' }], ready: true });
    expect(ids(result.current)).toEqual(['a:open']);
    rerender({ items: [{ id: 'b' }, { id: 'a' }], ready: true });
    expect(ids(result.current)).toEqual(['b:new', 'a:open']);
  });

  it('keeps a removed row in place while it closes', () => {
    const { result, rerender } = renderHook(({ items }) => useLeavingList(items, key, 280), {
      initialProps: { items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] },
    });
    rerender({ items: [{ id: 'a' }, { id: 'c' }] });
    expect(ids(result.current)).toEqual(['a:open', 'b:closing', 'c:open']);
    act(() => void vi.advanceTimersByTime(280));
    expect(ids(result.current)).toEqual(['a:open', 'c:open']);
  });

  it('a row that comes back while closing appears once, open', () => {
    const { result, rerender } = renderHook(({ items }) => useLeavingList(items, key, 280), {
      initialProps: { items: [{ id: 'a' }, { id: 'b' }] },
    });
    rerender({ items: [{ id: 'a' }] });
    act(() => void vi.advanceTimersByTime(100));
    rerender({ items: [{ id: 'a' }, { id: 'b' }] });
    expect(ids(result.current)).toEqual(['a:open', 'b:open']);
    act(() => void vi.advanceTimersByTime(300));
    expect(ids(result.current)).toEqual(['a:open', 'b:open']);
  });
});

describe('MOTION', () => {
  it('matches tokens', () => {
    const css = readFileSync(join(__dirname, '..', 'src', 'styles', 'tokens.css'), 'utf8');
    const ms = (name: string) => Number(new RegExp(`${name}: (\\d+)ms;`).exec(css)?.[1]);
    expect(ms('--gp-d-press')).toBe(MOTION.press);
    expect(ms('--gp-d-1')).toBe(MOTION.d1);
    expect(ms('--gp-d-2')).toBe(MOTION.d2);
    expect(ms('--gp-d-3')).toBe(MOTION.d3);
    expect(ms('--gp-d-seg')).toBe(MOTION.seg);
    expect(ms('--gp-d-tip')).toBe(MOTION.tipIn);
  });
});
