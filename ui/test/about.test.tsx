import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BuildInfo, UpdateState } from '../src/shell/native';
import { closeSettings } from '../src/screens/settings/sheetState';
import { findRow, lastPatch, openSheet } from './settings-helpers';

const stable: BuildInfo = {
  name: 'Gameplan',
  channel: 'stable',
  version: '0.5.0',
  build: '214',
  commit: 'a1b2c3d',
  pullRequest: null,
  tag: null,
  badge: null,
  fullVersion: '0.5.0 (build 214)',
  updates: true,
};

const shell = vi.hoisted(() => ({
  info: null as unknown,
  update: { state: 'idle' } as unknown,
}));
const bridge = vi.hoisted(() => ({
  buildInfo: vi.fn(async () => shell.info),
  updateState: vi.fn(async () => shell.update),
  checkForUpdates: vi.fn(async (_install: boolean) => undefined),
  restartToUpdate: vi.fn(async () => undefined),
  uninstall: vi.fn(async (_deleteData: boolean) => undefined),
  quit: vi.fn(async () => undefined),
}));
vi.mock('../src/shell/native', async (orig) => {
  const real = await orig<typeof import('../src/shell/native')>();
  return { ...real, native: { ...real.native, ...bridge } };
});

const setShell = (info: Partial<BuildInfo>, update: UpdateState = { state: 'idle' }) => {
  shell.info = { ...stable, ...info };
  shell.update = update;
};

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  setShell({});
});
afterEach(() => {
  act(() => closeSettings());
  document.querySelectorAll('body > button').forEach((b) => b.remove());
});

const about = () => screen.findByRole('region', { name: 'About Gameplan' });

describe('About', () => {
  it('is the last Settings page', async () => {
    openSheet('general');
    const tabs = await screen.findAllByRole('tab');
    expect(tabs.at(-1)).toHaveTextContent('About');
  });

  it('a stable build shows its name and version, with no channel tag', async () => {
    openSheet('about');
    const page = await about();
    expect(within(page).getByRole('heading', { name: 'Gameplan' })).toBeInTheDocument();
    expect(await within(page).findByText('Version 0.5.0 (build 214)')).toBeInTheDocument();
    expect(within(page).queryByTestId('channel-tag')).toBeNull();
  });

  it('a beta build carries its channel tag', async () => {
    setShell({ channel: 'beta', tag: 'Beta · build 214', fullVersion: '0.4.6 (build 214) · beta' });
    openSheet('about');
    expect(await screen.findByTestId('channel-tag')).toHaveTextContent('Beta · build 214');
    expect(screen.getByText('Version 0.4.6 (build 214) · beta')).toBeInTheDocument();
  });

  it('every support and legal item is a working link', async () => {
    openSheet('about');
    await about();
    const R = 'https://github.com/burinworks/gameplan';
    const want: [string, string][] = [
      ['GitHub', R],
      ['Report a Bug', `${R}/issues/new?template=bug_report.yml`],
      ['Ideas & Questions', `${R}/discussions`],
      ['Send Feedback', `${R}/issues/new?template=feedback.yml`],
      ['Security Issue', `${R}/security/advisories/new`],
      ['Privacy', `${R}/blob/main/PRIVACY.md`],
      ['License', `${R}/blob/main/LICENSE`],
      ['Acknowledgements', `${R}/blob/main/ACKNOWLEDGEMENTS.md`],
      ['Alexander Ikonnikov', 'https://github.com/cann1neof'],
    ];
    for (const [name, href] of want) expect(screen.getByRole('link', { name })).toHaveAttribute('href', href);
    expect(document.querySelector('[data-missing]')).toBeNull();
  });

  it('the app links the license texts it ships', async () => {
    document.documentElement.dataset.shell = 'tauri';
    Object.assign(window, { __TAURI_INTERNALS__: {} });
    try {
      openSheet('about');
      await about();
      expect(screen.getByRole('link', { name: 'Third-Party Licenses' })).toHaveAttribute('href', `${window.location.origin}/THIRD-PARTY-LICENSES.txt`);
    } finally {
      delete document.documentElement.dataset.shell;
      Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
    }
  });

  it('Quit Gameplan quits', async () => {
    openSheet('about');
    await userEvent.click(await screen.findByRole('button', { name: 'Quit Gameplan' }));
    expect(bridge.quit).toHaveBeenCalled();
  });

  it('footer names the copyright and the license', async () => {
    openSheet('about');
    await about();
    expect(screen.getByText(/© 2026 Alexander Ikonnikov · MIT License · Provided as is, without warranty of any kind\./)).toBeInTheDocument();
  });

  it('a stable build hides the tools until the version is clicked enough times', async () => {
    openSheet('about');
    const version = await screen.findByText('Version 0.5.0 (build 214)');
    expect(screen.queryByRole('button', { name: 'Uninstall Gameplan…' })).toBeNull();
    for (let i = 0; i < 9; i++) await userEvent.click(version);
    expect(screen.getByRole('button', { name: 'Uninstall Gameplan…' })).toBeInTheDocument();
  });

  it('a preview build shows the tools right away', async () => {
    setShell({ name: 'Gameplan Test', channel: 'test', tag: 'Test · build 214', updates: false });
    openSheet('about');
    expect(await screen.findByRole('button', { name: 'Uninstall Gameplan Test…' })).toBeInTheDocument();
  });

  it('Uninstall asks first and can delete the data too', async () => {
    setShell({ name: 'Gameplan Dev', channel: 'local', tag: 'Local build · a1b2c3d', updates: false });
    openSheet('about');
    await userEvent.click(await screen.findByRole('button', { name: 'Uninstall Gameplan Dev…' }));
    const sheet = await screen.findByRole('dialog', { name: 'Uninstall Gameplan Dev?' });
    expect(within(sheet).getByText(/Library\/Application Support\/Gameplan Dev/)).toBeInTheDocument();
    await userEvent.click(within(sheet).getByRole('checkbox', { name: /Also delete my data/ }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Move to Trash' }));
    expect(bridge.uninstall).toHaveBeenCalledWith(true);
  });
});

describe('Updates', () => {
  it('General has an Updates section with both switches', async () => {
    openSheet('general');
    expect(await screen.findByRole('region', { name: 'Updates' })).toBeInTheDocument();
    await waitFor(async () => expect(await findRow('Automatically install updates')).not.toHaveAttribute('aria-disabled'));
    expect(await findRow('Join the beta program')).toHaveTextContent('Get new features early');
  });

  it('Join the beta program saves and checks again at once', async () => {
    openSheet('general');
    await userEvent.click(within(await findRow('Join the beta program')).getByRole('switch'));
    await waitFor(() => expect(lastPatch()).toEqual({ beta_updates: true }));
    await waitFor(() => expect(bridge.checkForUpdates).toHaveBeenCalledWith(false));
  });

  it('Automatically install updates saves', async () => {
    openSheet('general');
    await userEvent.click(within(await findRow('Automatically install updates')).getByRole('switch'));
    await waitFor(() => expect(lastPatch()).toEqual({ auto_install_updates: false }));
  });

  it('Check for Updates checks without installing', async () => {
    openSheet('general');
    await userEvent.click(within(await findRow('Software update')).getByRole('button', { name: 'Check Now' }));
    expect(bridge.checkForUpdates).toHaveBeenCalledWith(false);
  });

  it('the row shows the version, and an update that is found can be installed', async () => {
    setShell({}, { state: 'available', version: '0.5.1' });
    openSheet('general');
    const row = await findRow('Software update');
    expect(await within(row).findByText('0.5.1 is available')).toBeInTheDocument();
    await userEvent.click(within(row).getByRole('button', { name: 'Install 0.5.1' }));
    expect(bridge.checkForUpdates).toHaveBeenCalledWith(true);
  });

  it('an installed update asks for a restart', async () => {
    setShell({}, { state: 'ready', version: '0.5.1' });
    openSheet('general');
    const row = await findRow('Software update');
    await userEvent.click(await within(row).findByRole('button', { name: 'Restart' }));
    expect(bridge.restartToUpdate).toHaveBeenCalled();
  });

  it('a build that does not update itself greys the section out and says why', async () => {
    setShell({ name: 'Gameplan Dev', channel: 'local', updates: false }, { state: 'off' });
    openSheet('general');
    await waitFor(async () => expect(await findRow('Join the beta program')).toHaveAttribute('aria-disabled', 'true'));
    expect(await findRow('Automatically install updates')).toHaveAttribute('aria-disabled', 'true');
    expect(await findRow('Software update')).toHaveTextContent('Only release builds update themselves');
  });
});

describe('About links in the app', () => {
  it('open in the browser through the shell', async () => {
    document.documentElement.dataset.shell = 'tauri';
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    const openUrl = vi.fn(async (_u: string) => undefined);
    const { native } = await import('../src/shell/native');
    native.openUrl = openUrl;
    try {
      openSheet('about');
      await userEvent.click(await screen.findByRole('link', { name: 'GitHub' }));
      expect(openUrl).toHaveBeenCalledWith('https://github.com/burinworks/gameplan');
    } finally {
      delete document.documentElement.dataset.shell;
      Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
      delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    }
  });
});
