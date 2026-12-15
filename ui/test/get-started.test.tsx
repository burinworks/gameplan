import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GetStartedId } from '../src/api/hooks';
import { AppActionsContext } from '../src/app/appActions';
import { Home } from '../src/screens/home/Home';
import { InboxRow } from '../src/screens/inbox/InboxRow';
import { TitleMenu } from '../src/screens/project/TitleMenu';
import { ResultRow } from '../src/screens/search/ResultRow';
import { Sidebar } from '../src/shell/Sidebar';
import { homeFixture, timelineFixture } from './fixtures/home';
import { projectTree } from './fixtures/project';
import { mockFetch } from './setup';

const IDS: GetStartedId[] = ['project', 'inbox', 'today', 'agent', 'demo'];
const started = (done: GetStartedId[] = [], visible = true) => ({
  showIntro: false,
  demoExists: !done.includes('demo'),
  demoSlug: done.includes('demo') ? null : 'launch-a-podcast',
  getStarted: { visible, items: IDS.map((id) => ({ id, done: done.includes(id) })) },
});

const demoTree = { ...projectTree, project: { ...projectTree.project, slug: 'launch-a-podcast', name: 'Launch a podcast', demo: true } };
const listItem = (slug: string, name: string, demo: boolean) => ({ id: slug, slug, name, color: '#5B5BD6', status: 'active', demo, progress: { pct: 25, done: 1, total: 4 }, atRisk: 0, milestones: [], nextMilestone: null });

function mount(ui: React.ReactNode, routes: Record<string, unknown>, path = '/') {
  const fetch = mockFetch({
    '/api/home': homeFixture,
    '/api/timeline': timelineFixture,
    '/api/settings': { week_start: 'mon', show_weekends: true },
    '/api/inbox': { count: 0, items: [] },
    '/api/overview': { archived: [], count: 0 },
    ...routes,
  });
  const loc = memoryLocation({ path, record: true });
  const actions = { openNewProject: vi.fn(), openSearch: vi.fn() };
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Router hook={loc.hook} searchHook={loc.searchHook}>
        <AppActionsContext.Provider value={actions}>{ui}</AppActionsContext.Provider>
      </Router>
    </QueryClientProvider>,
  );
  const sent = (method: string, path: string) => fetch.mock.calls.filter(([u, i]) => String(u).endsWith(path) && ((i as RequestInit | undefined)?.method ?? 'GET') === method);
  return { fetch, loc, actions, sent };
}

afterEach(() => vi.restoreAllMocks());

describe('Get started', () => {
  it('lists five steps with their buttons, above My plan', async () => {
    const t = mount(<Home />, { '/api/onboarding': started(['agent']) });
    const panel = await screen.findByRole('region', { name: 'Get started' });
    const rows = within(panel).getAllByRole('listitem');
    expect(rows.map((r) => r.querySelector('.home__starttitle')!.textContent)).toEqual([
      'Create your first project',
      'Capture something to Inbox',
      'Plan a task for today',
      'Connect an AI agent',
      'Remove the demo project',
    ]);
    expect(rows.map((r) => within(r).queryAllByRole('button')[0]?.textContent ?? null)).toEqual(['New Project', 'Open Inbox', 'Open Today', null, 'Remove']);
    expect(within(rows[3]!).getByRole('checkbox')).toHaveAttribute('aria-checked', 'true');
    expect(within(rows[0]!).getByRole('checkbox')).toHaveAttribute('aria-checked', 'false');
    expect(within(panel).getByText('1/5')).toBeInTheDocument();
    expect(panel.compareDocumentPosition(screen.getByRole('region', { name: 'My plan' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(within(rows[0]!).getByRole('button', { name: 'New Project' }));
    expect(t.actions.openNewProject).toHaveBeenCalled();
    fireEvent.click(within(rows[1]!).getByRole('button', { name: 'Open Inbox' }));
    expect(t.loc.history.at(-1)).toBe('/inbox');
  });

  it('puts Remove the demo project first once a real project exists', async () => {
    mount(<Home />, { '/api/onboarding': started(['project']) });
    const panel = await screen.findByRole('region', { name: 'Get started' });
    expect(within(panel).getAllByRole('listitem')[0]).toHaveAttribute('data-item', 'demo');
  });

  it('is hidden when the engine says so, and after ✕', async () => {
    const first = mount(<Home />, { '/api/onboarding': started([], false) });
    await screen.findByRole('region', { name: 'My plan' });
    await waitFor(() => expect(first.sent('GET', '/api/onboarding')).toHaveLength(1));
    expect(screen.queryByRole('region', { name: 'Get started' })).toBeNull();
  });

  it('✕ dismisses it for good', async () => {
    const t = mount(<Home />, { '/api/onboarding': started(), 'PATCH /api/settings': {} });
    const panel = await screen.findByRole('region', { name: 'Get started' });
    fireEvent.click(within(panel).getByRole('button', { name: 'Dismiss Get started' }));
    expect(screen.queryByRole('region', { name: 'Get started' })).toBeNull();
    await waitFor(() => expect(t.sent('PATCH', '/api/settings')).toHaveLength(1));
    expect(JSON.parse((t.sent('PATCH', '/api/settings')[0]![1] as RequestInit).body as string).get_started_dismissed_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('Remove asks first, then deletes the demo', async () => {
    const t = mount(<Home />, { '/api/onboarding': started(), 'DELETE /api/demo': () => new Response(null, { status: 204 }) });
    const panel = await screen.findByRole('region', { name: 'Get started' });
    fireEvent.click(within(panel).getByRole('button', { name: 'Remove' }));
    const sheet = await screen.findByRole('dialog', { name: 'Remove the demo project?' });
    expect(t.sent('DELETE', '/api/demo')).toHaveLength(0);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Remove demo' }));
    await waitFor(() => expect(t.sent('DELETE', '/api/demo')).toHaveLength(1));
  });
});

describe('Demo chip', () => {
  it('marks the demo in the sidebar, and only the demo', async () => {
    mount(<Sidebar onNewProject={() => {}} />, { '/api/projects': [listItem('launch-a-podcast', 'Launch a podcast', true), listItem('mine', 'Mine', false)] });
    const demo = (await screen.findByText('Launch a podcast')).closest('a')!;
    expect(within(demo).getByText('Demo')).toBeInTheDocument();
    expect(within(screen.getByText('Mine').closest('a')!).queryByText('Demo')).toBeNull();
  });

  it('marks the demo in the project header; its menu removes instead of archiving', async () => {
    const t = mount(<TitleMenu slug="launch-a-podcast" />, { '/api/projects/launch-a-podcast': demoTree, 'DELETE /api/demo': () => new Response(null, { status: 204 }) }, '/p/launch-a-podcast/timeline');
    expect(await screen.findByText('Demo')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Launch a podcast' }));
    expect(screen.queryByRole('menuitem', { name: 'Archive' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Delete…' })).toBeNull();
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Remove demo project' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove demo' }));
    await waitFor(() => expect(t.sent('DELETE', '/api/demo')).toHaveLength(1));
    await waitFor(() => expect(t.loc.history.at(-1)).toBe('/'));
  });

  it('a normal project keeps Archive and Delete and has no chip', async () => {
    mount(<TitleMenu slug="ship" />, { '/api/projects/ship': projectTree }, '/p/ship/timeline');
    fireEvent.click(await screen.findByRole('button', { name: 'Ship it' }));
    expect(await screen.findByRole('menuitem', { name: 'Archive' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Delete…' })).toBeInTheDocument();
    expect(screen.queryByText('Demo')).toBeNull();
  });

  it('marks demo search hits and demo Inbox rows', () => {
    const hit = { type: 'project', id: 'p', title: 'Launch a podcast', project: 'launch-a-podcast', path: 'Launch a podcast', score: 1, demo: true } as never;
    const plain = { type: 'project', id: 'q', title: 'Mine', project: 'mine', path: 'Mine', score: 1 } as never;
    const { unmount } = render(
      <div>
        <ResultRow hit={hit} term="pod" selected={false} compact onOpen={() => {}} id="a" />
        <ResultRow hit={plain} term="mi" selected={false} compact onOpen={() => {}} id="b" />
      </div>,
    );
    expect(screen.getAllByText('Demo')).toHaveLength(1);
    expect(within(document.getElementById('a')!).getByText('Demo')).toBeInTheDocument();
    unmount();
    const prefs = { timeFormat: '24h', dateFormat: 'DD/MM/YYYY' } as never;
    const row = (demo: boolean, id: string) => (
      <InboxRow item={{ id, text: 't', title: `Item ${id}`, lines: 1, by: demo ? 'demo' : 'you', at: '2026-12-09T09:00:00Z', demo }} state="open" selected={false} now={new Date('2026-12-09T10:00:00Z')} prefs={prefs} onOpen={() => {}} onDismiss={() => {}} onMakeTask={() => {}} onAddTodo={() => {}} />
    );
    mount(
      <ul>
        {row(true, 'a')}
        {row(false, 'b')}
      </ul>,
      { '/api/projects': [] },
    );
    expect(within(document.getElementById('gp-inbox-a')!).getByText('Demo')).toBeInTheDocument();
    expect(within(document.getElementById('gp-inbox-b')!).queryByText('Demo')).toBeNull();
  });
});

describe('demo removed elsewhere', () => {
  it('a window showing the demo project goes Home instead of keeping a deleted project', async () => {
    const { AppLayout } = await import('../src/app/App');
    let gone = false;
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    mockFetch({
      '/api/home': homeFixture,
      '/api/timeline': timelineFixture,
      '/api/settings': { week_start: 'mon', show_weekends: true },
      '/api/inbox': { count: 0, items: [] },
      '/api/overview': { archived: [], count: 0 },
      '/api/projects': () => (gone ? [] : [listItem('launch-a-podcast', 'Launch a podcast', true)]),
      '/api/projects/launch-a-podcast': () => (gone ? Response.json({ error: { code: 'not_found', message: 'gone' } }, { status: 404 }) : demoTree),
    });
    const loc = memoryLocation({ path: '/p/launch-a-podcast/list', record: true });
    render(
      <QueryClientProvider client={qc}>
        <Router hook={loc.hook} searchHook={loc.searchHook}>
          <AppLayout newProject={false} onNewProject={() => {}} />
        </Router>
      </QueryClientProvider>,
    );
    await screen.findByRole('region', { name: 'Project' });
    await waitFor(() => expect(screen.getAllByText('Demo').length).toBeGreaterThan(0));
    gone = true;
    await qc.invalidateQueries();
    await waitFor(() => expect(loc.history.at(-1)).toBe('/'));
    expect(await screen.findByRole('region', { name: 'Home' })).toBeInTheDocument();
  });
});
