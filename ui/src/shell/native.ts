export function isTauri(): boolean {
  return (
    typeof document !== 'undefined' &&
    document.documentElement.dataset.shell === 'tauri' &&
    typeof window !== 'undefined' &&
    '__TAURI_INTERNALS__' in window
  );
}

async function call(cmd: string, args?: Record<string, unknown>): Promise<void> {
  if (!isTauri()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke(cmd, args);
  } catch (e) {
    console.warn(`gameplan shell: ${cmd} failed`, e);
  }
}

export async function invokeValue<T>(cmd: string, args?: Record<string, unknown>, fallback: T | null = null): Promise<T | null> {
  if (!isTauri()) return fallback;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<T>(cmd, args);
  } catch (e) {
    console.warn(`gameplan shell: ${cmd} failed`, e);
    return null;
  }
}

export type HotkeyErrors = { capture?: string; popover?: string };

export type Channel = 'local' | 'pr' | 'test' | 'beta' | 'stable';

export interface BuildInfo {
  name: string;
  channel: Channel;
  version: string;
  build: string | null;
  commit: string | null;
  pullRequest: string | null;
  tag: string | null;
  badge: string | null;
  fullVersion: string;
  updates: boolean;
}

export type UpdateState =
  | { state: 'off' | 'idle' | 'checking' | 'upToDate' }
  | { state: 'available' | 'installing' | 'ready'; version: string }
  | { state: 'failed'; message: string };

export const UPDATE_EVENT = 'gp://update';

export const native = {
  openMain: (path?: string): Promise<void> => call('open_main', { path: path ?? null }),
  showIntro: (): Promise<void> => call('show_intro'),
  finishIntro: (path: string): Promise<void> => call('finish_intro', { path }),
  setLoginItem: (on: boolean): Promise<void> => call('set_login_item', { on }),
  setMenuBarIcon: (on: boolean): Promise<void> => call('set_menu_bar_icon', { on }),
  hidePopover: (): Promise<void> => call('hide_popover'),
  fitPopover: (height: number): Promise<void> => call('fit_popover', { height }),
  quit: (): Promise<void> => call('quit'),
  setAppIcon: (png: number[] | null): Promise<void> => call('set_app_icon', { png }),
  setWindowOpacity: (opacity: number, appearance: string = 'system'): Promise<void> => call('set_window_opacity', { opacity, appearance }),
  setHotkeys: async (h: { capture: string | null }): Promise<HotkeyErrors> =>
    (await invokeValue<HotkeyErrors>('set_hotkeys', h, {})) ?? {},
  notify: (n: { title: string; body: string; path: string; sound?: boolean }): Promise<void> => call('notify', { title: n.title, body: n.body, path: n.path, sound: n.sound === true }),
  notifyPermission: async (): Promise<boolean> => (await invokeValue<boolean>('notify_permission', undefined, true)) ?? false,
  pickFolder: async (): Promise<string | null> => invokeValue<string>('pick_folder'),
  reveal: (path: string): Promise<void> => call('reveal_path', { path }),
  restartEngine: (): Promise<void> => call('restart_engine'),
  setDockBadge: (count: number | null): Promise<void> => call('set_dock_badge', { count }),
  buildInfo: (): Promise<BuildInfo | null> => invokeValue<BuildInfo>('build_info'),
  updateState: async (): Promise<UpdateState> => (await invokeValue<UpdateState>('update_state')) ?? { state: 'off' },
  checkForUpdates: (install: boolean): Promise<void> => call('check_for_updates', { install }),
  restartToUpdate: (): Promise<void> => call('restart_to_update'),
  openUrl: (url: string): Promise<void> => call('open_url', { url }),
  openFile: (url: string): Promise<string | null> => invokeValue<string>('open_file', { url }),
  uninstall: (deleteData: boolean): Promise<void> => call('uninstall', { deleteData }),
};

export function onNavigate(cb: (path: string) => void): () => void {
  return onShellEvent<string>('gp://navigate', cb);
}

export function onShellEvent<T = unknown>(name: string, cb: (payload: T) => void): () => void {
  if (!isTauri()) return () => {};
  let stop: (() => void) | undefined;
  let stopped = false;
  void import('@tauri-apps/api/event')
    .then(({ listen }) => listen<T>(name, (e) => cb(e.payload)))
    .then((un) => {
      if (stopped) un();
      else stop = un;
    })
    .catch((e) => console.warn(`gameplan shell: ${name} listener failed`, e));
  return () => {
    stopped = true;
    stop?.();
  };
}
