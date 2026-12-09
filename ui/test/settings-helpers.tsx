import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { vi } from 'vitest';
import type { PublicSettings } from '../src/api/types';
import { App } from '../src/app/App';
import { SettingsSheet } from '../src/screens/settings/SettingsSheet';
import { openSettings, type SettingsPage } from '../src/screens/settings/sheetState';
import { settingsFixture } from './fixtures/settings';
import { mockFetch } from './setup';

export const patches: Record<string, unknown>[] = [];
export const lastPatch = () => patches[patches.length - 1];

export function api(settings: Partial<PublicSettings> = {}, extra: Record<string, unknown> = {}) {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
  patches.length = 0;
  let current: PublicSettings = { ...settingsFixture, ...settings };
  return mockFetch({
    '/api/projects': [],
    '/api/inbox': { count: 0, items: [] },
    '/api/overview': { archived: [], count: 0 },
    '/api/settings': () => current,
    '/api/agents': [],
    '/api/info': { port: 4747, configuredPort: 4747, dbPath: '/Users/alex/Library/Application Support/Gameplan/gameplan.db' },
    'PATCH /api/settings': ({ body }: { body: Record<string, unknown> }) => {
      patches.push(body);
      current = { ...current, ...body } as PublicSettings;
      return current;
    },
    ...extra,
  });
}

export const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

export function renderAt(path: string, settings: Partial<PublicSettings> = {}, extra: Record<string, unknown> = {}) {
  const fetch = api(settings, extra);
  const loc = memoryLocation({ path, record: true });
  render(
    <QueryClientProvider client={client()}>
      <Router hook={loc.hook} searchHook={loc.searchHook}>
        <App />
      </Router>
    </QueryClientProvider>,
  );
  return { loc, fetch };
}

export function openSheet(page: SettingsPage, settings: Partial<PublicSettings> = {}, extra: Record<string, unknown> = {}) {
  const fetch = api(settings, extra);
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
  return { opener, fetch };
}

export const rowFor = (label: string) => {
  const el = screen.getAllByText((_, n) => n?.classList.contains('gp-set-row__label') === true && n.textContent === label)[0];
  return el!.closest<HTMLElement>('[data-row]')!;
};

export const findRow = async (label: string) => {
  await screen.findAllByText((_, n) => n?.classList.contains('gp-set-row__label') === true && n.textContent === label);
  return rowFor(label);
};

export async function pick(label: string, option: string) {
  const row = await findRow(label);
  await userEvent.click(within(row).getByRole('button', { name: new RegExp(`^${label}`) }));
  await userEvent.click(await screen.findByRole('menuitemradio', { name: option }).catch(() => screen.findByRole('menuitem', { name: option })));
}
