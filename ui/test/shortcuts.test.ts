import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useShortcut } from '../src/app/shortcuts';

function press(target: EventTarget, init: KeyboardEventInit) {
  target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
}

describe('useShortcut', () => {
  it('mod+k fires from an input', () => {
    const fn = vi.fn();
    renderHook(() => useShortcut('mod+k', fn));
    const input = document.body.appendChild(document.createElement('input'));
    press(input, { key: 'k', ctrlKey: true });
    expect(fn).toHaveBeenCalledTimes(1);
    input.remove();
  });

  it('mod+n does not fire from an input but does from the body', () => {
    const fn = vi.fn();
    renderHook(() => useShortcut('mod+n', fn));
    const input = document.body.appendChild(document.createElement('input'));
    press(input, { key: 'n', ctrlKey: true });
    expect(fn).not.toHaveBeenCalled();
    press(document.body, { key: 'n', ctrlKey: true });
    expect(fn).toHaveBeenCalledTimes(1);
    input.remove();
  });

  it('mod+shift+n needs shift; plain mod+n ignores it', () => {
    const a = vi.fn();
    const b = vi.fn();
    renderHook(() => {
      useShortcut('mod+shift+n', a);
      useShortcut('mod+n', b);
    });
    press(document.body, { key: 'N', ctrlKey: true, shiftKey: true });
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).not.toHaveBeenCalled();
  });

  it('when() false suppresses', () => {
    const fn = vi.fn();
    renderHook(() => useShortcut('escape', fn, { when: () => false }));
    press(document.body, { key: 'Escape' });
    expect(fn).not.toHaveBeenCalled();
  });
});

describe('APP_SHORTCUTS', () => {
  it('lists the in-app shortcuts once, in order', async () => {
    const { APP_SHORTCUTS } = await import('../src/app/shortcuts');
    expect(APP_SHORTCUTS.map((s) => [s.label, s.display])).toEqual([
      ['Search', '⌘K'],
      ['New task', '⌘N'],
      ['New project', '⇧⌘N'],
      ['Timeline · List · Updates', '⌘1–3'],
      ['Undo', '⌘Z'],
      ['Jump to today', 'T'],
      ['Settings', '⌘,'],
      ['Bigger · smaller · actual text size', '⌘+ ⌘− ⌘0'],
    ]);
  });
});

describe('text size shortcuts', () => {
  it('⌘= and ⌘− step through the text size levels; ⌘0 resets', async () => {
    const { nextScale } = await import('../src/lib/uiScale');
    expect(nextScale(100, 1)).toBe(110);
    expect(nextScale(100, -1)).toBe(90);
    expect(nextScale(180, 1)).toBe(180);
    expect(nextScale(85, -1)).toBe(85);
    expect(nextScale(120, 1)).toBe(125);
  });
});
