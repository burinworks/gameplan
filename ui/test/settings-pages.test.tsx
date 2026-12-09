import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeSettings } from '../src/screens/settings/sheetState';
import { findRow, lastPatch, openSheet, pick, rowFor } from './settings-helpers';

const bridge = vi.hoisted(() => ({ setLoginItem: vi.fn(async () => undefined), setMenuBarIcon: vi.fn(async () => undefined) }));
vi.mock('../src/shell/native', async (orig) => {
  const real = await orig<typeof import('../src/shell/native')>();
  return { ...real, native: { ...real.native, ...bridge } };
});

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});
afterEach(() => {
  act(() => closeSettings());
  document.querySelectorAll('body > button').forEach((b) => b.remove());
});

describe('General', () => {
  it('two columns Launch | Menu bar & Dock; Hide window at login disabled while Open at login is off', async () => {
    openSheet('general', { open_at_login: false });
    expect(await screen.findByRole('region', { name: 'Launch' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Menu bar & Dock' })).toBeInTheDocument();
    expect(await findRow('Hide window at login')).toHaveAttribute('aria-disabled', 'true');
    expect(rowFor('Open at login')).not.toHaveAttribute('aria-disabled');
  });

  it('Open on launch saves open_to', async () => {
    openSheet('general');
    await userEvent.click(within(await findRow('Open on launch')).getByRole('radio', { name: 'Last screen' }));
    await waitFor(() => expect(lastPatch()).toEqual({ open_to: 'last' }));
  });

  it('Badge app icon saves dock_badge and the preview badge follows it', async () => {
    openSheet('general');
    expect(await screen.findByTestId('dock-badge')).toBeInTheDocument();
    await pick('Badge app icon', 'Off');
    await waitFor(() => expect(lastPatch()).toEqual({ dock_badge: 'none' }));
    await waitFor(() => expect(screen.queryByTestId('dock-badge')).toBeNull());
    await pick('Badge app icon', 'Overdue tasks');
    await waitFor(() => expect(lastPatch()).toEqual({ dock_badge: 'overdue' }));
  });

  it('Show in menu bar off hides the menu bar glyph in the preview and calls native.setMenuBarIcon(false)', async () => {
    openSheet('general');
    expect(await screen.findByTestId('menubar-glyph')).toBeInTheDocument();
    await userEvent.click(within(await findRow('Show in menu bar')).getByRole('switch'));
    await waitFor(() => expect(bridge.setMenuBarIcon).toHaveBeenCalledWith(false));
    expect(lastPatch()).toEqual({ menu_bar_icon: false });
    expect(screen.queryByTestId('menubar-glyph')).toBeNull();
  });

  it('Open at login saves then calls the bridge', async () => {
    openSheet('general');
    await userEvent.click(within(await findRow('Open at login')).getByRole('switch'));
    await waitFor(() => expect(bridge.setLoginItem).toHaveBeenCalledWith(false));
    expect(lastPatch()).toEqual({ open_at_login: false });
  });
});
