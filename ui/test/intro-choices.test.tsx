import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setTransport } from '../src/api/client';
import { Intro } from '../src/screens/intro/Intro';
import { nav } from '../src/screens/intro/finish';
import { SCENES } from '../src/screens/intro/scenes';
import { introNav } from '../src/screens/settings/rows/intro';
import { native } from '../src/shell/native';
import { settingsFixture } from './fixtures/settings';
import { findRow, openSheet } from './settings-helpers';
import { mockFetch } from './setup';

const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

function open(step: number) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduced-motion') }));
  const patches: Record<string, unknown>[] = [];
  mockFetch({
    '/api/settings': { ...settingsFixture, week_start: 'sun' },
    '/api/onboarding': { showIntro: true, demoExists: false, demoSlug: null, getStarted: { visible: false, items: [] } },
    '/api/projects': [],
    '/api/home': { today: '2026-12-09', todayTasks: [], atRisk: [], rescheduled: [], plan: [], pickUp: [], alsoToday: [], needsReview: [], doneThisWeek: { count: 0, items: [] } },
    '/api/timeline': [],
    '/api/inbox': { count: 0, items: [] },
    '/api/overview': { archived: [], count: 0 },
    'PATCH /api/settings': (r: { body: Record<string, unknown> }) => (patches.push(r.body), settingsFixture),
  });
  const finished = vi.spyOn(native, 'finishIntro').mockResolvedValue();
  const login = vi.spyOn(native, 'setLoginItem').mockResolvedValue();
  const tray = vi.spyOn(native, 'setMenuBarIcon').mockResolvedValue();
  vi.spyOn(nav, 'leave').mockImplementation(() => {});
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Intro scenes={SCENES} />
    </QueryClientProvider>,
  );
  const go = (n: number) => fireEvent.click(screen.getByRole('button', { name: `Step ${n}` }));
  go(step);
  return { patches, finished, login, tray, go };
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  setTransport(null);
  vi.restoreAllMocks();
  document.documentElement.removeAttribute('data-theme');
});

describe('Make it yours', () => {
  it('an accent recolours the intro at once', async () => {
    open(7);
    const swatches = screen.getByRole('radiogroup', { name: 'Accent colour' });
    expect(within(swatches).getAllByRole('radio')).toHaveLength(13);
    fireEvent.click(within(swatches).getByRole('radio', { name: 'Orange' }));
    expect(document.documentElement.style.getPropertyValue('--gp-accent')).toBe('#E8800F');
    expect(within(swatches).getByRole('radio', { name: 'Orange' })).toHaveAttribute('aria-checked', 'true');
  });

  it('appearance switches the theme', () => {
    open(7);
    const seg = screen.getByRole('radiogroup', { name: 'Appearance' });
    fireEvent.click(within(seg).getByRole('radio', { name: 'Dark' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    fireEvent.click(within(seg).getByRole('radio', { name: 'Light' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });
});

describe("You're set", () => {
  it('starts from what the Mac and the engine say', async () => {
    open(8);
    const panel = screen.getByRole('region', { name: 'Setup' });
    expect(within(panel).getByRole('switch', { name: 'Open at login' })).toHaveAttribute('aria-checked', 'true');
    expect(within(panel).getByRole('switch', { name: 'Show in menu bar' })).toHaveAttribute('aria-checked', 'true');
    expect(within(panel).getByRole('button', { name: `Time zone: ${ZONE}` })).toBeInTheDocument();
    expect(await within(panel).findByRole('button', { name: 'Week starts on: Sunday' })).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole('button', { name: 'Week starts on: Sunday' }));
    fireEvent.click(await screen.findByRole('menuitemradio', { name: 'Saturday' }));
    expect(await within(panel).findByRole('button', { name: 'Week starts on: Saturday' })).toBeInTheDocument();
  });

  it('Start sends every choice and applies the two switches', async () => {
    const t = open(7);
    fireEvent.click(screen.getByRole('radio', { name: 'Green' }));
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Appearance' })).getByRole('radio', { name: 'Dark' }));
    t.go(8);
    fireEvent.click(screen.getByRole('switch', { name: 'Open at login' }));
    await screen.findByRole('button', { name: 'Week starts on: Sunday' });
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await waitFor(() => expect(t.finished).toHaveBeenCalledWith('/'), { timeout: 2000 });
    expect(t.patches).toHaveLength(1);
    expect(t.patches[0]).toMatchObject({ accent: '#2E9E58', appearance: 'dark', open_at_login: false, menu_bar_icon: true, time_zone: ZONE, week_start: 'sun' });
    expect(t.login).toHaveBeenCalledWith(false);
    expect(t.tray).toHaveBeenCalledWith(true);
  });
});

describe('Settings rows', () => {
  it('Show intro again opens the intro', async () => {
    const shown = vi.spyOn(introNav, 'open').mockImplementation(() => {});
    openSheet('general', {}, { '/api/onboarding': { showIntro: false, demoExists: true, demoSlug: 'launch-a-podcast', getStarted: { visible: false, items: [] } } });
    const row = await findRow('Show intro again');
    fireEvent.click(within(row).getByRole('button', { name: 'Show intro' }));
    expect(shown).toHaveBeenCalled();
    await waitFor(() => expect(document.querySelector('[data-row="add_demo"]')).toBeNull());
  });

  it('Add demo project shows only while there is none, and adds it', async () => {
    let exists = false;
    const { fetch } = openSheet(
      'general',
      {},
      {
        '/api/onboarding': () => ({ showIntro: false, demoExists: exists, demoSlug: exists ? 'launch-a-podcast' : null, getStarted: { visible: false, items: [] } }),
        'POST /api/demo': () => ((exists = true), { slug: 'launch-a-podcast' }),
      },
    );
    const row = await findRow('Add demo project');
    fireEvent.click(within(row).getByRole('button', { name: 'Add demo' }));
    await waitFor(() => expect(fetch.mock.calls.some(([u, i]) => String(u).endsWith('/api/demo') && (i as RequestInit | undefined)?.method === 'POST')).toBe(true));
    await waitFor(() => expect(document.querySelector('[data-row="add_demo"]')).toBeNull());
  });
});
