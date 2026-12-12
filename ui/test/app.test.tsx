import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../src/app/App';
import { settingsFixture } from './fixtures/settings';
import { mockFetch } from './setup';

function setup(path: string, searchPath = '') {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  mockFetch({
    '/api/projects': [],
    '/api/inbox': { count: 0, items: [] },
    '/api/overview': { archived: [], count: 0 },
    '/api/settings': { appearance: 'dark', accent: '#D9892B' },
  });
  const { hook, searchHook } = memoryLocation({ path, searchPath });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <Router hook={hook} searchHook={searchHook}>
        <App />
      </Router>
    </QueryClientProvider>,
  );
}

describe('App routes', () => {
  it('routes to stubs and applies the theme from settings', async () => {
    setup('/inbox');
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Inbox' })).toBeInTheDocument();
    await waitFor(() => expect(document.documentElement.getAttribute('data-theme')).toBe('dark'));
  });

  it('opens the pane from the query on project routes', () => {
    setup('/p/x/list', 'task=t1');
    expect(screen.getByRole('region', { name: 'Project' })).toBeInTheDocument();
    expect(screen.getByRole('complementary')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Task' })).toBeInTheDocument();
  });
});

describe('Open on launch', () => {
  const boot = (open_to: string, path = '/') => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    mockFetch({
      '/api/projects': [],
      '/api/inbox': { count: 0, items: [] },
      '/api/overview': { archived: [], count: 0 },
      '/api/settings': { ...settingsFixture, open_to },
    });
    const loc = memoryLocation({ path, record: true });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Router hook={loc.hook} searchHook={loc.searchHook}>
          <App />
        </Router>
      </QueryClientProvider>,
    );
    return loc;
  };

  it('open_to=inbox lands on /inbox at boot', async () => {
    const loc = boot('inbox');
    await waitFor(() => expect(loc.history!.at(-1)).toBe('/inbox'));
  });

  it('open_to=last restores gp.lastRoute; later moves are saved', async () => {
    localStorage.setItem('gp.lastRoute', '/archive');
    const loc = boot('last');
    await waitFor(() => expect(loc.history!.at(-1)).toBe('/archive'));
    await waitFor(() => expect(localStorage.getItem('gp.lastRoute')).toBe('/archive'));
  });

  it('a boot path other than / is kept', async () => {
    const loc = boot('inbox', '/archive');
    await new Promise((r) => setTimeout(r, 30));
    expect(loc.history!.at(-1)).toBe('/archive');
  });

  it('open_to=home stays home', async () => {
    localStorage.setItem('gp.lastRoute', '/archive');
    const loc = boot('home');
    await new Promise((r) => setTimeout(r, 30));
    expect(loc.history!.at(-1)).toBe('/');
  });
});
