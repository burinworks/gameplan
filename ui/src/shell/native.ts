/**
 * The UI's only door to the macOS app shell. Outside the app (a plain browser tab) every call resolves to undefined
 * and does nothing, and nothing here throws into the UI. @tauri-apps/api loads only when the app is actually there.
 */

/** True inside Gameplan.app: the shell marked the page and its runtime is present. */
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
  /** Shows the main window (creating it if needed) and, with a path, sends the UI there. */
  openMain: (path?: string): Promise<void> => call('open_main', { path: path ?? null }),
  setLoginItem: (on: boolean): Promise<void> => call('set_login_item', { on }),
  setMenuBarIcon: (on: boolean): Promise<void> => call('set_menu_bar_icon', { on }),
  hidePopover: (): Promise<void> => call('hide_popover'),
  /** Sizes the menu bar popover window to its content height (CSS px). */
  fitPopover: (height: number): Promise<void> => call('fit_popover', { height }),
  /** Quits the app and stops its engine (same as ⌘Q). */
  quit: (): Promise<void> => call('quit'),
};

/** Calls cb when the shell asks the main window to show a path (menu bar row, Settings…). Returns a stop function. */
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
