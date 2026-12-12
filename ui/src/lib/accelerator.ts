const SYMBOLS: Record<string, string> = { Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Cmd: '⌘' };
const ORDER = ['Ctrl', 'Alt', 'Shift', 'Cmd'];
const ARROWS: Record<string, string> = { Up: '↑', Down: '↓', Left: '←', Right: '→' };
const NAMED: Record<string, string> = { Space: 'Space', Enter: 'Enter', Tab: 'Tab', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right' };

function keyName(e: KeyboardEvent): string | null {
  const code = e.code ?? '';
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^F([1-9]|1[0-2])$/.test(code)) return code;
  if (NAMED[code]) return NAMED[code]!;
  if (e.key === ' ') return 'Space';
  if (NAMED[e.key]) return NAMED[e.key]!;
  if (/^[a-z0-9]$/i.test(e.key)) return e.key.toUpperCase();
  if (/^F([1-9]|1[0-2])$/.test(e.key)) return e.key;
  return null;
}

export function toAccelerator(e: KeyboardEvent): string | null {
  if (!e.metaKey && !e.ctrlKey && !e.altKey) return null;
  const key = keyName(e);
  if (!key) return null;
  const mods = [e.metaKey && 'Cmd', e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean) as string[];
  return [...mods, key].join('+');
}

export function acceleratorKeys(a: string): string[] {
  const parts = a.split('+');
  const key = parts.pop()!;
  const mods = ORDER.filter((m) => parts.includes(m)).map((m) => SYMBOLS[m]!);
  return [...mods, ARROWS[key] ?? key];
}

export const formatAccelerator = (a: string): string => acceleratorKeys(a).join('');
