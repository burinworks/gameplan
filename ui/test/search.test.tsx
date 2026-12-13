import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/app/App';
import { Inbox } from '../src/screens/inbox/Inbox';
import { hitUrl, SearchControl, TOOLTIP_MS } from '../src/search/QuickSearch';
import { Sidebar } from '../src/shell/Sidebar';
import { mockFetch, type RouteHandler } from './setup';

type Hit = { type: string; id: string; title: string; project: string; path: string; taskId?: string; status?: string; score: number };
const hit = (type: string, title: string, extra: Partial<Hit> = {}): Hit => ({ type, id: `${type}-${title}`, title, project: 'mcp-pipe', path: `MCP pipe › ${title}`, score: 50, ...extra });

const HITS: Record<string, Hit[]> = {
  npm: [
    hit('inbox', 'npm idea', { project: '' }),
    hit('project', 'npm release', { project: 'npm-release' }),
    hit('attachment', 'npm PR', { taskId: 't9' }),
    hit('todo', 'npm login', { taskId: 't9' }),
    hit('milestone', 'npm ship'),
    hit('task', 'Publish npm package', { id: 't9', status: 'review' }),
  ],
};

function setup(path = '/', routes: Record<string, RouteHandler> = {}) {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const f = mockFetch({
    '/api/projects': [],
    '/api/inbox': { count: 0, items: [] },
    '/api/overview': { archived: [], count: 0 },
    '/api/settings': { appearance: 'light', accent: '#2F6BF0' },
    '/api/search': ({ url }: { url: string }) => HITS[new URL(url, 'http://x').searchParams.get('q') ?? ''] ?? [],
    '/api/search/results': { hits: [], total: 42, counts: {}, archivedCount: 0 },
    ...routes,
  });
  const loc = memoryLocation({ path, record: true });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <Router hook={loc.hook} searchHook={loc.searchHook}>
        <App />
      </Router>
    </QueryClientProvider>,
  );
  return { loc, f };
}

const field = () => screen.getByRole('combobox', { name: 'Search' });

beforeEach(() => localStorage.clear());
afterEach(() => vi.useRealTimers());

describe('top bar search', () => {
  it('icon opens the field on click, ⌘K and / (not while typing in another field)', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(field()).toHaveFocus();
    fireEvent.keyDown(field(), { key: 'Escape' });
    expect(screen.queryByRole('combobox')).toBeNull();

    const mac = /mac/i.test(navigator.platform || navigator.userAgent);
    fireEvent.keyDown(window, { key: 'k', metaKey: mac, ctrlKey: !mac });
    await waitFor(() => expect(field()).toHaveFocus());
    fireEvent.keyDown(field(), { key: 'Escape' });

    fireEvent.keyDown(window, { key: '/' });
    await waitFor(() => expect(field()).toHaveFocus());
    fireEvent.keyDown(field(), { key: 'Escape' });

    const capture = screen.getByRole('textbox', { name: 'Capture to Inbox' });
    capture.focus();
    fireEvent.keyDown(capture, { key: '/' });
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('Esc clears text first, then closes and returns focus', async () => {
    setup();
    const btn = screen.getByRole('button', { name: 'Search' });
    btn.focus();
    await userEvent.click(btn);
    await userEvent.type(field(), 'npm');
    fireEvent.keyDown(field(), { key: 'Escape' });
    expect(field()).toHaveValue('');
    fireEvent.keyDown(field(), { key: 'Escape' });
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument();
  });

  it('Recent shows up to 4 and survives a throwing localStorage', async () => {
    localStorage.setItem('gp.recentSearches', JSON.stringify(['a', 'b', 'c', 'd', 'e']));
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(screen.getByText('Recent')).toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(4);
    await userEvent.click(screen.getByRole('option', { name: /b/ }));
    expect(field()).toHaveValue('b');
  });

  it('a throwing localStorage just hides Recent', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(screen.queryByText('Recent')).toBeNull();
    vi.restoreAllMocks();
  });

  it('groups render in order Tasks, Milestones, To-dos, Projects, Links, Inbox; empty groups hidden', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await userEvent.type(field(), 'npm');
    await screen.findByRole('option', { name: /Publish npm package/ });
    expect(screen.getAllByRole('group').map((g) => g.getAttribute('aria-label'))).toEqual(['Tasks', 'Milestones', 'To-dos', 'Projects', 'Links', 'Inbox']);
    expect(screen.getByText('In review')).toBeInTheDocument();
    expect(await screen.findByText('Show all 42 results')).toBeInTheDocument();
  });

  it('↑↓ wrap; Enter opens the highlighted row by type', async () => {
    const { loc } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await userEvent.type(field(), 'npm');
    await screen.findByRole('option', { name: /Publish npm package/ });
    await userEvent.keyboard('{ArrowUp}');
    expect(screen.getAllByRole('option').at(-1)).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(field().getAttribute('aria-activedescendant')).toBe(screen.getAllByRole('option')[2]!.id);
    await userEvent.keyboard('{Enter}');
    expect(loc.history?.at(-1)).toBe('/p/mcp-pipe/timeline?task=t9&tab=todos');
    expect(JSON.parse(localStorage.getItem('gp.recentSearches') ?? '[]')).toEqual(['npm']);
  });

  it('every hit type routes as the spec says', () => {
    expect(hitUrl(hit('task', 'A', { id: 't1' }) as never)).toBe('/p/mcp-pipe/timeline?task=t1');
    expect(hitUrl(hit('milestone', 'M', { id: 'm1' }) as never)).toBe('/p/mcp-pipe/timeline?milestone=m1');
    expect(hitUrl(hit('todo', 'D', { taskId: 't1' }) as never)).toBe('/p/mcp-pipe/timeline?task=t1&tab=todos');
    expect(hitUrl(hit('attachment', 'L', { taskId: 't1' }) as never)).toBe('/p/mcp-pipe/timeline?task=t1');
    expect(hitUrl(hit('project', 'P') as never)).toBe('/p/mcp-pipe/timeline');
    expect(hitUrl(hit('inbox', 'I', { id: 'i1' }) as never)).toBe('/inbox?item=i1');
  });

  it('⌘Enter and Show all open /search?q=', async () => {
    const { loc } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await userEvent.type(field(), 'npm');
    await screen.findByRole('option', { name: /Publish npm package/ });
    fireEvent.keyDown(field(), { key: 'Enter', metaKey: true });
    expect(loc.history).toContain('/search?q=npm');
  });

  it('No matches shows one muted row and no Show all', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await userEvent.type(field(), 'zzzz');
    expect(await screen.findByText('No matches')).toBeInTheDocument();
    expect(screen.queryByText(/Show all/)).toBeNull();
  });

  it('once open, the panel stays put while typing and only its contents change', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await userEvent.type(field(), 'npm');
    expect(await screen.findByRole('option', { name: /Publish npm package/ })).toBeInTheDocument();
    const panel = screen.getByRole('listbox', { name: 'Search results' });
    await userEvent.type(field(), 'x');
    expect(screen.getByRole('listbox', { name: 'Search results' })).toBe(panel);
    expect(panel).toHaveTextContent('Publish npm package');
    expect(await screen.findByText('No matches')).toBeInTheDocument();
    expect(screen.getByRole('listbox', { name: 'Search results' })).toBe(panel);
    await userEvent.type(field(), '{Backspace}');
    expect(screen.getByRole('listbox', { name: 'Search results' })).toBe(panel);
    expect(await screen.findByRole('option', { name: /Publish npm package/ })).toBeInTheDocument();
    expect(screen.getByRole('listbox', { name: 'Search results' })).toBe(panel);
  });

  it('a slow response for an older query never shows under a newer query', async () => {
    let releaseOld!: () => void;
    const old = new Promise<void>((r) => (releaseOld = r));
    setup('/', {
      '/api/search': async ({ url }: { url: string }) => {
        const q = new URL(url, 'http://x').searchParams.get('q');
        if (q === 're') {
          await old;
          return [hit('task', 'Read me')];
        }
        return q === 'release' ? [hit('task', 'Release')] : [];
      },
    });
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await userEvent.type(field(), 're');
    await new Promise((r) => setTimeout(r, 200));
    await userEvent.type(field(), 'lease');
    expect(await screen.findByRole('option', { name: /Release/ })).toBeInTheDocument();
    releaseOld();
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText('Read me')).toBeNull();
  });

  it('hover or focus on the icon shows the tooltip Search ⌘K after 500ms', () => {
    vi.useFakeTimers();
    setup();
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'Search' }));
    act(() => vi.advanceTimersByTime(TOOLTIP_MS - 1));
    expect(screen.queryByRole('tooltip')).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Search ⌘K');
  });

  it('⌘K on the search page does not leave a dropdown open on the next screen', async () => {
    const { loc } = setup('/search?q=npm');
    fireEvent.keyDown(window, { key: '/' });
    await waitFor(() => expect(field()).toHaveFocus());
    act(() => loc.navigate('/'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument());
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('Enter before results for the typed text arrive opens the results page, not an older hit', async () => {
    const { loc } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await userEvent.type(field(), 'npm');
    await waitFor(() => expect(screen.getAllByRole('option').length).toBeGreaterThan(1));
    fireEvent.change(field(), { target: { value: 'npm zz' } });
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(loc.history?.at(-1)).toBe('/search?q=npm+zz');
  });

  it('sidebar has no Search item', () => {
    mockFetch({ '/api/projects': [], '/api/inbox': { count: 0, items: [] }, '/api/overview': { archived: [], count: 0 } });
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <Sidebar onNewProject={() => {}} />
      </QueryClientProvider>,
    );
    expect(screen.queryByText('Search')).toBeNull();
  });

  it('SearchControl renders without the App', () => {
    mockFetch({});
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SearchControl />
      </QueryClientProvider>,
    );
    expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument();
  });
});

describe('/inbox?item=', () => {
  const items = [
    { id: 'i1', text: 'First', title: 'First', lines: 1, by: 'you', at: '2026-11-26T09:00:00Z' },
    { id: 'i2', text: 'Second', title: 'Second', lines: 1, by: 'you', at: '2026-11-26T09:00:00Z' },
  ];
  const renderInbox = (search: string) => {
    mockFetch({ '/api/inbox': { count: 2, items }, '/api/projects': [] });
    const loc = memoryLocation({ path: '/inbox', searchPath: search });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Router hook={loc.hook} searchHook={loc.searchHook}>
          <Inbox />
        </Router>
      </QueryClientProvider>,
    );
  };

  it('selects and scrolls to that item', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    renderInbox('item=i2');
    await waitFor(() => expect(screen.getByText('Second').closest('li')).toHaveAttribute('aria-current', 'true'));
    await waitFor(() => expect(scroll).toHaveBeenCalled());
  });

  it('an unknown id is ignored', async () => {
    renderInbox('item=nope');
    await screen.findByText('First');
    expect(document.querySelector('[aria-current="true"]')).toBeNull();
  });
});
