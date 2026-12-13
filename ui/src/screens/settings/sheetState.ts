import { useSyncExternalStore } from 'react';

export type SettingsPage = 'general' | 'appearance' | 'notifications' | 'shortcuts' | 'date-time' | 'data' | 'about';

export const SETTINGS_PAGES: { id: SettingsPage; label: string; tile: string }[] = [
  { id: 'general', label: 'General', tile: '#5F6670' },
  { id: 'appearance', label: 'Appearance', tile: '#2F6BF0' },
  { id: 'notifications', label: 'Notifications', tile: '#E5484D' },
  { id: 'shortcuts', label: 'Keyboard Shortcuts', tile: '#8E8E93' },
  { id: 'date-time', label: 'Date & Time', tile: '#E8800F' },
  { id: 'data', label: 'Data', tile: '#1E96AC' },
  { id: 'about', label: 'About', tile: '#8E8E93' },
];

export const isSettingsPage = (s: string | undefined): s is SettingsPage => SETTINGS_PAGES.some((p) => p.id === s);

const MOVED: Record<string, SettingsPage> = { tasks: 'general', agents: 'general' };

export const resolveSettingsPage = (s: string | undefined): SettingsPage | undefined => (isSettingsPage(s) ? s : s ? MOVED[s] : undefined);

const PAGE_KEY = 'gp.settings.page';

function storedPage(): SettingsPage {
  try {
    const v = localStorage.getItem(PAGE_KEY) ?? undefined;
    return resolveSettingsPage(v) ?? 'general';
  } catch {
    return 'general';
  }
}

interface SheetState {
  open: boolean;
  page: SettingsPage;
}

let state: SheetState = { open: false, page: 'general' };
let opener: HTMLElement | null = null;
const listeners = new Set<() => void>();

function emit(next: SheetState) {
  state = next;
  for (const l of listeners) l();
}

export function openSettings(page?: SettingsPage): void {
  if (!state.open) {
    const active = document.activeElement;
    opener = active instanceof HTMLElement && active !== document.body ? active : null;
  }
  const p = page ?? (state.open ? state.page : storedPage());
  try {
    localStorage.setItem(PAGE_KEY, p);
  } catch {
  }
  emit({ open: true, page: p });
}

export function setSettingsPage(page: SettingsPage): void {
  openSettings(page);
}

export function closeSettings(): void {
  if (!state.open) return;
  emit({ ...state, open: false });
  const back = opener;
  opener = null;
  if (back?.isConnected) back.focus();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function useSettingsSheet(): SheetState {
  return useSyncExternalStore(subscribe, () => state, () => state);
}
