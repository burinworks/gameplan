import { useEffect, useRef } from 'react';

const isMac = (): boolean => typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent);

function inField(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
}

export function matches(combo: string, e: KeyboardEvent): boolean {
  const parts = combo.toLowerCase().split('+');
  const key = parts[parts.length - 1]!;
  const mods = new Set(parts.slice(0, -1));
  const mac = isMac();
  const wantMod = mods.has('mod');
  const modDown = mac ? e.metaKey : e.ctrlKey;
  const otherDown = mac ? e.ctrlKey : e.metaKey;
  if (wantMod !== modDown || otherDown) return false;
  if (mods.has('shift') !== e.shiftKey || mods.has('alt') !== e.altKey) return false;
  return e.key.toLowerCase() === key;
}

const ALWAYS = new Set(['escape', 'mod+k']);

export function useShortcut(combo: string, handler: (e: KeyboardEvent) => void, opts?: { when?: () => boolean }): void {
  const h = useRef(handler);
  const when = useRef(opts?.when);
  h.current = handler;
  when.current = opts?.when;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!matches(combo, e)) return;
      if (inField(e.target) && !ALWAYS.has(combo.toLowerCase())) return;
      if (when.current && !when.current()) return;
      e.preventDefault();
      h.current(e);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [combo]);
}

export const KEYS = {
  search: 'mod+k',
  newTask: 'mod+n',
  newProject: 'mod+shift+n',
  timeline: 'mod+1',
  list: 'mod+2',
  updates: 'mod+3',
  undo: 'mod+z',
  today: 't',
  settings: 'mod+,',
  textBigger: 'mod+=',
  textSmaller: 'mod+-',
  textReset: 'mod+0',
} as const;

export function displayCombo(combo: string): string {
  const parts = combo.split('+');
  const key = parts.pop()!;
  const sym = (m: string) => (m === 'mod' ? '⌘' : m === 'shift' ? '⇧' : m === 'alt' ? '⌥' : m === 'ctrl' ? '⌃' : '');
  const order = ['ctrl', 'alt', 'shift', 'mod'];
  return order.filter((m) => parts.includes(m)).map(sym).join('') + key.toUpperCase();
}

export const APP_SHORTCUTS: { combo: string; label: string; display: string }[] = [
  { combo: KEYS.search, label: 'Search', display: displayCombo(KEYS.search) },
  { combo: KEYS.newTask, label: 'New task', display: displayCombo(KEYS.newTask) },
  { combo: KEYS.newProject, label: 'New project', display: displayCombo(KEYS.newProject) },
  { combo: KEYS.timeline, label: 'Timeline · List · Updates', display: '⌘1–3' },
  { combo: KEYS.undo, label: 'Undo', display: displayCombo(KEYS.undo) },
  { combo: KEYS.today, label: 'Jump to today', display: displayCombo(KEYS.today) },
  { combo: KEYS.settings, label: 'Settings', display: displayCombo(KEYS.settings) },
  { combo: KEYS.textBigger, label: 'Bigger · smaller · actual text size', display: '⌘+ ⌘− ⌘0' },
];
