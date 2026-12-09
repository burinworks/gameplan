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

export const native = {
  openMain: (path?: string): Promise<void> => call('open_main', { path: path ?? null }),
  setLoginItem: (on: boolean): Promise<void> => call('set_login_item', { on }),
  setMenuBarIcon: (on: boolean): Promise<void> => call('set_menu_bar_icon', { on }),
  hidePopover: (): Promise<void> => call('hide_popover'),
  fitPopover: (height: number): Promise<void> => call('fit_popover', { height }),
  quit: (): Promise<void> => call('quit'),
  setAppIcon: (png: number[] | null): Promise<void> => call('set_app_icon', { png }),
  setDockBadge: (count: number | null): Promise<void> => call('set_dock_badge', { count }),
};

export function onNavigate(cb: (path: string) => void): () => void {
  if (!isTauri()) return () => {};
  let stop: (() => void) | undefined;
  let stopped = false;
  void import('@tauri-apps/api/event')
    .then(({ listen }) => listen<string>('gp://navigate', (e) => cb(e.payload)))
    .then((un) => {
      if (stopped) un();
      else stop = un;
    })
    .catch((e) => console.warn('gameplan shell: navigate listener failed', e));
  return () => {
    stopped = true;
    stop?.();
  };
}
