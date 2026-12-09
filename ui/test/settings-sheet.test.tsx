import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/app/App';
import { SettingsSheet } from '../src/screens/settings/SettingsSheet';
import { closeSettings, openSettings, type SettingsPage } from '../src/screens/settings/sheetState';
import { settingsFixture } from './fixtures/settings';
import { mockFetch } from './setup';

function api(extra: Record<string, unknown> = {}) {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  mockFetch({
    '/api/projects': [],
    '/api/inbox': { count: 0, items: [] },
    '/api/overview': { archived: [], count: 0 },
    '/api/settings': settingsFixture,
    ...extra,
  });
}

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

export function renderAt(path: string) {
  api();
  const loc = memoryLocation({ path, record: true });
  render(
    <QueryClientProvider client={client()}>
      <Router hook={loc.hook} searchHook={loc.searchHook}>
        <App />
      </Router>
    </QueryClientProvider>,
  );
  return { loc };
}

export function openSheet(page: SettingsPage, extra: Record<string, unknown> = {}) {
  api(extra);
  const loc = memoryLocation({ path: '/' });
  const opener = document.createElement('button');
  opener.textContent = 'Opener';
  document.body.appendChild(opener);
  opener.focus();
  render(
    <QueryClientProvider client={client()}>
      <Router hook={loc.hook}>
        <SettingsSheet />
      </Router>
    </QueryClientProvider>,
  );
  act(() => openSettings(page));
  return { opener };
}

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

  it('nav lists 8 pages in order; ↓ moves to the next page', async () => {
    openSheet('general');
    const items = screen.getAllByRole('tab').map((t) => t.textContent);
    expect(items).toEqual(['General', 'Appearance', 'Notifications', 'Keyboard Shortcuts', 'Date & Time', 'Tasks & Inbox', 'AI Agents', 'Data']);
    screen.getByRole('tab', { name: 'General' }).focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('tab', { name: 'Appearance' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Appearance' })).toHaveFocus();
    expect(localStorage.getItem('gp.settings.page')).toBe('appearance');
  });

  it('clicking a page swaps the title', async () => {
    openSheet('general');
    await userEvent.click(screen.getByRole('tab', { name: 'AI Agents' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('AI Agents');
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
});
