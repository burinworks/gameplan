import { describe, expect, it } from 'vitest';
import { formatAccelerator, toAccelerator } from '../src/lib/accelerator';

const key = (k: string, mods: Partial<Record<'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey', boolean>> = {}, code?: string) =>
  new KeyboardEvent('keydown', { key: k, code, ...mods });

describe('accelerator', () => {
  it('toAccelerator needs a modifier besides Shift', () => {
    expect(toAccelerator(key('a', { shiftKey: true }))).toBeNull();
    expect(toAccelerator(key('a'))).toBeNull();
    expect(toAccelerator(key(' ', { altKey: true, shiftKey: true }, 'Space'))).toBe('Alt+Shift+Space');
    expect(toAccelerator(key('g', { metaKey: true, altKey: true }, 'KeyG'))).toBe('Cmd+Alt+G');
  });

  it('uses the physical key when Alt changes the character', () => {
    expect(toAccelerator(key('©', { altKey: true, metaKey: true }, 'KeyG'))).toBe('Cmd+Alt+G');
    expect(toAccelerator(key('¡', { altKey: true, ctrlKey: true }, 'Digit1'))).toBe('Ctrl+Alt+1');
  });

  it('a lone modifier or an unsupported key gives null', () => {
    expect(toAccelerator(key('Meta', { metaKey: true }, 'MetaLeft'))).toBeNull();
    expect(toAccelerator(key('[', { metaKey: true }, 'BracketLeft'))).toBeNull();
    expect(toAccelerator(key('F5', { ctrlKey: true }, 'F5'))).toBe('Ctrl+F5');
    expect(toAccelerator(key('ArrowUp', { altKey: true }, 'ArrowUp'))).toBe('Alt+Up');
  });

  it('formatAccelerator uses Mac symbols in ⌃⌥⇧⌘ order', () => {
    expect(formatAccelerator('Cmd+Shift+Alt+K')).toBe('⌥⇧⌘K');
    expect(formatAccelerator('Alt+Shift+Space')).toBe('⌥⇧Space');
    expect(formatAccelerator('Ctrl+Cmd+Up')).toBe('⌃⌘↑');
  });
});
