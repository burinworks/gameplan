import { afterEach, describe, expect, it, vi } from 'vitest';

const invoke = vi.fn(async () => undefined);
const unlisten = vi.fn();
const listen = vi.fn(async (_e: string, cb: (ev: { payload: string }) => void) => {
  cb({ payload: '/p/site/timeline' });
  return unlisten;
});
vi.mock('@tauri-apps/api/core', () => ({ invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen }));

const { isTauri, native, onNavigate } = await import('../src/shell/native');

function mockTauri(on = true) {
  document.documentElement.dataset.shell = on ? 'tauri' : 'web';
  if (on) (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
  else delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
}

describe('native bridge', () => {
  afterEach(() => {
    mockTauri(false);
    invoke.mockClear();
    listen.mockClear();
  });

  it('outside Tauri every bridge call resolves and does nothing', async () => {
    mockTauri(false);
    expect(isTauri()).toBe(false);
    await expect(native.setLoginItem(true)).resolves.toBeUndefined();
    await expect(native.setMenuBarIcon(false)).resolves.toBeUndefined();
    await expect(native.openMain('/p/x')).resolves.toBeUndefined();
    await expect(native.hidePopover()).resolves.toBeUndefined();
    await expect(native.quit()).resolves.toBeUndefined();
    await expect(native.finishIntro('/p/x/timeline')).resolves.toBeUndefined();
    await expect(native.showIntro()).resolves.toBeUndefined();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('a notice asks for a sound only when it carries one', async () => {
    mockTauri();
    await native.notify({ title: 'Allow?', body: 'b', path: '/settings/general', sound: true });
    await native.notify({ title: 'Today', body: 'b', path: '/' });
    expect(invoke.mock.calls).toEqual([
      ['notify', { title: 'Allow?', body: 'b', path: '/settings/general', sound: true }],
      ['notify', { title: 'Today', body: 'b', path: '/', sound: false }],
    ]);
  });

  it('data-shell=tauri alone (no Tauri runtime) is not Tauri', () => {
    document.documentElement.dataset.shell = 'tauri';
    expect(isTauri()).toBe(false);
  });

  it('in Tauri each call invokes its command', async () => {
    mockTauri();
    await native.setLoginItem(false);
    await native.setMenuBarIcon(true);
    await native.openMain('/settings');
    await native.openMain();
    await native.hidePopover();
    await native.fitPopover(300);
    await native.quit();
    expect(invoke.mock.calls).toEqual([
      ['set_login_item', { on: false }],
      ['set_menu_bar_icon', { on: true }],
      ['open_main', { path: '/settings' }],
      ['open_main', { path: null }],
      ['hide_popover', undefined],
      ['fit_popover', { height: 300 }],
      ['quit', undefined],
    ]);
  });

  it('a failing command does not throw into the UI', async () => {
    mockTauri();
    invoke.mockRejectedValueOnce(new Error('no such command'));
    await expect(native.setLoginItem(true)).resolves.toBeUndefined();
  });

  it('onNavigate is a no-op outside Tauri and listens for gp://navigate inside', async () => {
    const cb = vi.fn();
    onNavigate(cb)();
    expect(listen).not.toHaveBeenCalled();
    mockTauri();
    const stop = onNavigate(cb);
    await vi.waitFor(() => expect(cb).toHaveBeenCalledWith('/p/site/timeline'));
    expect(listen.mock.calls[0]![0]).toBe('gp://navigate');
    stop();
    expect(unlisten).toHaveBeenCalled();
  });
});
