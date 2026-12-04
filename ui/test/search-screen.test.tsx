import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/app/App';
import { parseSearchUrl, searchUrl, type SearchUrlState } from '../src/app/routes';
import { taskDetail } from './fixtures/pane';
import { mockFetch, type RouteHandler } from './setup';

type Hit = Record<string, unknown>;
const hit = (type: string, title: string, extra: Hit = {}): Hit => ({
  type,
  id: `${type}-${title}`,
  title,
  project: 'mcp-pipe',
  projectName: 'MCP pipe',
  path: `MCP pipe › ${title}`,
  score: 50,
  ...extra,
});
const counts = (n: Partial<Record<string, number>> = {}) => ({ all: 0, task: 0, todo: 0, milestone: 0, project: 0, attachment: 0, inbox: 0, ...n });
const result = (hits: Hit[], extra: Hit = {}) => ({ hits, total: hits.length, counts: counts({ all: hits.length, task: hits.length }), archivedCount: 0, ...extra });

const TASK = taskDetail({ id: 't1', title: 'Signed npm 1.0 release', project: { slug: 'mcp-pipe', name: 'MCP pipe', color: '#6E7CF5' } } as never);

function setup(path: string, routes: Record<string, RouteHandler> = {}) {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const calls: string[] = [];
  mockFetch({
    '/api/projects': [{ slug: 'mcp-pipe', name: 'MCP pipe', milestones: [], progress: { pct: 0 } }],
    '/api/inbox': { count: 0, items: [] },
    '/api/overview': { archived: [], count: 0 },
    '/api/settings': { appearance: 'light', accent: '#2F6BF0' },
    '/api/search/results': ({ url }: { url: string }) => {
      calls.push(url);
      return result([hit('task', 'Release notes', { id: 't1', status: 'todo', start: '2026-12-01', end: '2026-12-03', priority: 'p1', doneBy: 'ai' }), hit('todo', 'Release checklist', { taskId: 't1', done: false })]);
    },
    '/api/tasks/t1': TASK,
    ...routes,
  });
  const [p, sp] = path.split('?');
  const loc = memoryLocation({ path: p!, searchPath: sp ?? '', record: true });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <Router hook={loc.hook} searchHook={loc.searchHook}>
        <App />
      </Router>
    </QueryClientProvider>,
  );
  return { loc, calls, qc };
}

const last = (loc: { history?: string[] }) => loc.history!.at(-1)!;

beforeEach(() => localStorage.clear());

describe('search URL state', () => {
  it('parseSearchUrl(searchUrl(s)) round-trips every field; defaults are omitted', () => {
    const full: SearchUrlState = {
      q: 'release “now”',
      type: 'task',
      in: ['mcp-pipe', 'site'],
      status: ['open', 'review'],
      prio: ['p1'],
      by: ['ai', 'together'],
      when: '2026-12-01..2026-12-05',
      archived: true,
      sort: 'due',
      group: true,
      task: 't1',
      taskIn: 'mcp-pipe',
      tab: 'todos',
    };
    expect(parseSearchUrl(searchUrl(full).split('?')[1]!)).toEqual(full);
    expect(searchUrl({ q: 'x', in: [], status: [], prio: [], by: [], archived: false, sort: 'relevance', group: false })).toBe('/search?q=x');
  });
});

describe('SearchScreen', () => {
  it('header shows “release” and the total; tabs show counts, 0 dimmed', async () => {
    setup('/search?q=release');
    const heading = await screen.findByRole('heading', { name: /“release”/ });
    await waitFor(() => expect(heading).toHaveTextContent('“release”2'));
    const tabs = screen.getByRole('tablist', { name: 'Type' });
    expect(within(tabs).getByRole('tab', { name: /All/ })).toHaveAttribute('aria-selected', 'true');
    expect(within(tabs).getByRole('tab', { name: /Milestones/ })).toHaveClass('is-empty');
    await userEvent.click(within(tabs).getByRole('tab', { name: /Milestones/ }));
  });

  it('choosing Status Open adds a chip Status Open and status=open to the URL; × removes it', async () => {
    const { loc } = setup('/search?q=release');
    await screen.findAllByTestId('result-row');
    await userEvent.click(screen.getByRole('button', { name: 'Status' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Open' }));
    expect(last(loc)).toBe('/search?q=release&status=open');
    expect(await screen.findByText('Status Open')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove Status Open' }));
    expect(last(loc)).toBe('/search?q=release');
  });

  it('two values read Status Open, Review', async () => {
    setup('/search?q=release&status=open,review');
    expect(await screen.findByText('Status Open, Review')).toBeInTheDocument();
  });

  it('Clear appears with any filter and resets them all', async () => {
    const { loc } = setup('/search?q=release&status=open&prio=p1&by=ai&when=week&in=mcp-pipe');
    await userEvent.click(await screen.findByRole('button', { name: 'Clear' }));
    expect(last(loc)).toBe('/search?q=release');
  });

  it('sort menu: picking Due date sets sort=due; Group by type sets group=1', async () => {
    const { loc } = setup('/search?q=release');
    await userEvent.click(await screen.findByRole('button', { name: /Sort Relevance/ }));
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Due date' }));
    expect(last(loc)).toBe('/search?q=release&sort=due');
    await userEvent.click(await screen.findByRole('button', { name: /Sort Due date/ }));
    await userEvent.click(screen.getByRole('switch', { name: 'Group by type' }));
    expect(last(loc)).toBe('/search?q=release&sort=due&group=1');
  });

  it('Dates: This week sets when=week', async () => {
    const { loc } = setup('/search?q=release');
    await userEvent.click(await screen.findByRole('button', { name: 'Dates' }));
    await userEvent.click(screen.getByRole('radio', { name: 'This week' }));
    expect(last(loc)).toBe('/search?q=release&when=week');
  });

  it('Show more loads the next 50', async () => {
    const page = (offset: number) => Array.from({ length: 50 }, (_, i) => hit('task', `Row ${offset + i}`));
    const { calls } = setup('/search?q=row', {
      '/api/search/results': ({ url }: { url: string }) => {
        const off = Number(new URL(url, 'http://x').searchParams.get('offset'));
        return { hits: page(off), total: 120, counts: counts({ all: 120, task: 120 }), archivedCount: 0 };
      },
    });
    expect(await screen.findAllByTestId('result-row')).toHaveLength(50);
    await userEvent.click(screen.getByRole('button', { name: 'Show more' }));
    await waitFor(() => expect(screen.getAllByTestId('result-row')).toHaveLength(100));
    expect(calls).toHaveLength(0);
  });

  it('empty q → Search your projects with Recent buttons', async () => {
    localStorage.setItem('gp.recentSearches', JSON.stringify(['npm', 'docs']));
    const { loc } = setup('/search?q=');
    expect(await screen.findByText('Search your projects')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'docs' }));
    expect(last(loc)).toBe('/search?q=docs');
  });

  it('no match without filters → No results for “q”', async () => {
    setup('/search?q=zzz', { '/api/search/results': result([]) });
    expect(await screen.findByText('No results for “zzz”')).toBeInTheDocument();
  });

  it('no match with filters → No results with these filters, Clear filters, Show 3 in archived projects sets archived=1', async () => {
    const { loc } = setup('/search?q=zzz&status=done', { '/api/search/results': result([], { archivedCount: 3 }) });
    expect(await screen.findByText('No results with these filters')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show 3 in archived projects' }));
    expect(last(loc)).toBe('/search?q=zzz&status=done&archived=1');
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(last(loc)).toBe('/search?q=zzz&archived=1');
  });

  it('a 400 from the API shows an error toast and keeps the last results', async () => {
    const { loc } = setup('/search?q=release', {
      '/api/search/results': ({ url }: { url: string }) =>
        url.includes('when=')
          ? Response.json({ error: { code: 'invalid', message: 'when must be overdue, week, 2weeks or YYYY-MM-DD..YYYY-MM-DD' } }, { status: 400 })
          : result([hit('task', 'Release notes')]),
    });
    await screen.findAllByTestId('result-row');
    loc.navigate('/search?q=release&when=2026-13-01..2026-12-01');
    expect(await screen.findByRole('alert')).toHaveTextContent(/When must be/);
    expect(screen.getAllByTestId('result-row')).toHaveLength(1);
  });

  it('an SSE-style invalidation refetches without dropping task, filters or the highlighted row', async () => {
    let title = 'Release notes';
    const { loc, qc } = setup('/search?q=release&status=open&task=t1&task_in=mcp-pipe', {
      '/api/search/results': () => result([hit('task', title, { id: 't1' })]),
    });
    await screen.findByTitle('Release notes');
    title = 'Release notes v2';
    await qc.invalidateQueries();
    expect(await screen.findByTitle('Release notes v2')).toBeInTheDocument();
    expect(last(loc)).toContain('task=t1');
    expect(last(loc)).toContain('status=open');
    expect(screen.getAllByTestId('result-row')[0]).toHaveAttribute('aria-selected', 'true');
  });

  it('RTL titles render with dir=auto; % and quotes in q show literally in the title', async () => {
    setup('/search?q=' + encodeURIComponent('50% "x"'), { '/api/search/results': result([hit('task', 'שחרור גרסה')]) });
    expect(await screen.findByRole('heading', { name: /“50% "x"”/ })).toBeInTheDocument();
    const title = await screen.findByTitle('שחרור גרסה');
    expect(title).toHaveAttribute('dir', 'auto');
  });

  it('non-task rows navigate away', async () => {
    const { loc } = setup('/search?q=ship', { '/api/search/results': result([hit('milestone', 'Ship', { id: 'm1' })]) });
    fireEvent.click(await screen.findByTestId('result-row'));
    expect(loc.history).toContain('/p/mcp-pipe/timeline?milestone=m1');
  });

  it('clicking a task row opens the pane beside the results; list shows Name + Status only', async () => {
    const { loc } = setup('/search?q=release');
    const rows = await screen.findAllByTestId('result-row');
    fireEvent.click(rows[0]!);
    expect(last(loc)).toBe('/search?q=release&task=t1&task_in=mcp-pipe');
    expect(await screen.findByRole('region', { name: 'Task' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Dates' })).toBeNull();
    expect(screen.getByRole('columnheader', { name: 'Status' })).toBeInTheDocument();
    expect(screen.getAllByTestId('result-row')[0]).toHaveAttribute('aria-selected', 'true');
  });

  it('to-do row opens its task on the To-dos tab; link row on Details', async () => {
    const { loc } = setup('/search?q=release', {
      '/api/search/results': result([hit('todo', 'Release checklist', { taskId: 't1' }), hit('attachment', 'Release PR', { taskId: 't1', kind: 'pr' })]),
    });
    const rows = await screen.findAllByTestId('result-row');
    fireEvent.click(rows[0]!);
    expect(last(loc)).toBe('/search?q=release&task=t1&task_in=mcp-pipe&tab=todos');
    expect(await screen.findByRole('tab', { name: /To-dos/, selected: true })).toBeInTheDocument();
    fireEvent.click(screen.getAllByTestId('result-row')[1]!);
    expect(last(loc)).toBe('/search?q=release&task=t1&task_in=mcp-pipe');
  });

  it('Open in timeline navigates to /p/<slug>/timeline?task=<id>', async () => {
    const { loc } = setup('/search?q=release&task=t1&task_in=mcp-pipe');
    await userEvent.click(await screen.findByRole('button', { name: 'Open in timeline' }));
    expect(loc.history).toContain('/p/mcp-pipe/timeline?task=t1');
  });

  it('Open in timeline is absent on project routes', async () => {
    setup('/p/mcp-pipe/list?task=t1', { '/api/projects/mcp-pipe': { project: { slug: 'mcp-pipe', name: 'MCP pipe', areas: [] }, milestones: [] } });
    await screen.findByRole('region', { name: 'Task' });
    expect(screen.queryByRole('button', { name: 'Open in timeline' })).toBeNull();
  });

  it('task param for a deleted task closes the pane and drops the param', async () => {
    const { loc } = setup('/search?q=release&task=gone&task_in=mcp-pipe', {
      '/api/tasks/gone': Response.json({ error: { code: 'not_found', message: 'task gone not found' } }, { status: 404 }),
    });
    await waitFor(() => expect(last(loc)).toBe('/search?q=release'));
    expect(screen.queryByRole('region', { name: 'Task' })).toBeNull();
  });

  it('↑↓ move the highlight, Enter opens, Esc closes the pane, second Esc focuses the top-bar field', async () => {
    const { loc } = setup('/search?q=release');
    await screen.findAllByTestId('result-row');
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(screen.getAllByTestId('result-row')[0]).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(screen.getAllByTestId('result-row')[1]).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(last(loc)).toBe('/search?q=release&task=t1&task_in=mcp-pipe');
    await screen.findByRole('region', { name: 'Task' });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(last(loc)).toBe('/search?q=release');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('combobox', { name: 'Search' })).toHaveFocus();
  });
});
