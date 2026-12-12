import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsSheet } from '../src/screens/settings/SettingsSheet';
import { closeSettings } from '../src/screens/settings/sheetState';
import { ROWS, SettingRow } from '../src/screens/settings/rows';
import type { RowDef } from '../src/screens/settings/rows/types';
import { settingsFixture } from './fixtures/settings';
import { openSheet, renderAt, client, api } from './settings-helpers';

beforeEach(() => localStorage.clear());
afterEach(() => {
  act(() => closeSettings());
  document.querySelectorAll('body > button').forEach((b) => b.remove());
});

describe('Settings sheet', () => {
  it('⌘, opens the sheet over the current screen on the last page', async () => {
    localStorage.setItem('gp.settings.page', 'data');
    renderAt('/inbox');
    fireEvent.keyDown(document.body, { key: ',', ctrlKey: true });
    const dlg = await screen.findByRole('dialog', { name: 'Settings' });
    expect(within(dlg).getByRole('heading', { level: 1 })).toHaveTextContent('Data');
    expect(screen.getByRole('region', { name: 'Inbox' })).toBeInTheDocument();
  });

  it('deep link /settings/notifications redirects to the previous screen and opens that page', async () => {
    const { loc } = renderAt('/settings/notifications');
    expect(await screen.findByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
    expect(loc.history!.at(-1)).toBe('/');
  });

  it('the sidebar Settings item opens the sheet and is current while open', async () => {
    renderAt('/inbox');
    const link = screen.getByRole('link', { name: 'Settings' });
    await userEvent.click(link);
    expect(await screen.findByRole('dialog', { name: 'Settings' })).toBeInTheDocument();
    expect(link).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('region', { name: 'Inbox' })).toBeInTheDocument();
  });

  it('nav lists 6 pages in order; ↓ moves to the next page', async () => {
    openSheet('general');
    const items = screen.getAllByRole('tab').map((t) => t.textContent);
    expect(items).toEqual(['General', 'Appearance', 'Notifications', 'Keyboard Shortcuts', 'Date & Time', 'Data']);
    screen.getByRole('tab', { name: 'General' }).focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('tab', { name: 'Appearance' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Appearance' })).toHaveFocus();
    expect(localStorage.getItem('gp.settings.page')).toBe('appearance');
  });

  it('clicking a page swaps the title', async () => {
    openSheet('general');
    await userEvent.click(screen.getByRole('tab', { name: 'Data' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Data');
  });

  it.each(['agents', 'tasks'])('old /settings/%s links open General', async (old) => {
    const { resolveSettingsPage } = await import('../src/screens/settings/sheetState');
    expect(resolveSettingsPage(old)).toBe('general');
    expect(resolveSettingsPage('nope')).toBeUndefined();
  });

  it.each([
    ['Esc', async () => void (await userEvent.keyboard('{Escape}'))],
    ['✕', async () => void (await userEvent.click(screen.getByRole('button', { name: 'Close settings' })))],
    ['backdrop', async () => void (await userEvent.click(document.querySelector('.gp-set-scrim')!))],
  ])('%s closes it and focus returns to the opener', async (_, close) => {
    const { opener } = openSheet('general');
    await close();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Settings' })).toBeNull());
    expect(opener).toHaveFocus();
  });

  it('Tab stays inside the sheet', async () => {
    openSheet('general');
    const dlg = screen.getByRole('dialog', { name: 'Settings' });
    screen.getByRole('button', { name: 'Close settings' }).focus();
    await userEvent.tab();
    expect(dlg.contains(document.activeElement)).toBe(true);
    await userEvent.tab({ shift: true });
    expect(dlg.contains(document.activeElement)).toBe(true);
  });

  describe('search', () => {
    const probe: RowDef[] = [
      { id: 'probe_theme', page: 'appearance', label: 'Theme', keywords: ['dark mode'], icon: 'contrast', tile: '#2F6BF0', render: () => <span>theme control</span> },
    ];
    beforeEach(() => void ROWS.push(...probe));
    afterEach(() => void ROWS.splice(ROWS.length - probe.length, probe.length));

    it('⌘F focuses search; results replace the page, no nav item selected', async () => {
      openSheet('general');
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'f', ctrlKey: true });
      expect(screen.getByRole('searchbox', { name: 'Search settings' })).toHaveFocus();
      await userEvent.keyboard('dark');
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Results for “dark”');
      expect(screen.queryByRole('tab', { selected: true })).toBeNull();
      expect(screen.getByText('Appearance', { selector: 'h3' })).toBeInTheDocument();
      expect(screen.getAllByText('dark', { selector: 'mark' }).length).toBeGreaterThan(0);
      expect(screen.getByText('theme control')).toBeInTheDocument();
    });

    it('highlights the matched part of the label', async () => {
      openSheet('general');
      await userEvent.type(screen.getByRole('searchbox'), 'summ');
      expect(screen.getAllByText(/^summ$/i, { selector: 'mark' })).toHaveLength(2);
    });

    it('no match → "No settings match “…”"; Esc clears to the last page, next Esc closes', async () => {
      openSheet('data');
      await userEvent.type(screen.getByRole('searchbox'), 'zzz');
      expect(screen.getByText('No settings match “zzz”')).toBeInTheDocument();
      await userEvent.keyboard('{Escape}');
      expect(screen.getByRole('searchbox')).toHaveValue('');
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Data');
      expect(screen.getByRole('tab', { name: 'Data' })).toHaveAttribute('aria-selected', 'true');
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Settings' })).toBeNull());
    });

    it('the clear button empties the field', async () => {
      openSheet('general');
      await userEvent.type(screen.getByRole('searchbox'), 'dark');
      await userEvent.click(screen.getByRole('button', { name: 'Clear search' }));
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('General');
    });

    it('results keep the disabled state of the page and the controls work', async () => {
      openSheet('general', { notify_daily: false });
      await userEvent.type(screen.getByRole('searchbox'), 'remind');
      const due = () => document.querySelector('[data-row="notify_due"]');
      await waitFor(() => expect(due()).toHaveAttribute('aria-disabled', 'true'));
      await userEvent.click(await screen.findByRole('switch', { name: 'Reminders & daily summary' }));
      await waitFor(() => expect(due()).not.toHaveAttribute('aria-disabled'));
    });

    it('results show the inline error of a refused change', async () => {
      openSheet('general', {}, {
        'PATCH /api/settings': () => Response.json({ error: { code: 'invalid', message: 'nope' } }, { status: 400 }),
      });
      await userEvent.type(screen.getByRole('searchbox'), 'daily');
      await userEvent.click(await screen.findByRole('switch', { name: 'Reminders & daily summary' }));
      expect(await screen.findByRole('alert')).toBeInTheDocument();
    });
  });

  it('a lone SettingRow renders tile, label and control at row size', async () => {
    api();
    ROWS.push({ id: 'probe_lone', page: 'general', label: 'Lone', keywords: [], icon: 'gear', tile: '#000', render: () => <span>ctl</span> });
    render(
      <QueryClientProvider client={client()}>
        <SettingRow id="probe_lone" />
      </QueryClientProvider>,
    );
    expect(await screen.findByText('ctl')).toBeInTheDocument();
    expect(screen.getByText('Lone').closest('[data-row]')).toHaveClass('gp-set-row');
    ROWS.pop();
  });
});

