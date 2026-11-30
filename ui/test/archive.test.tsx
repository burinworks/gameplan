import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../src/app/App';
import { errorLine } from '../src/lib/format';
import { Archived } from '../src/screens/archive/Archived';
import { ProjectSettings } from '../src/screens/project/ProjectSettings';
import { AppSettings } from '../src/screens/settings/AppSettings';
import { Sidebar } from '../src/shell/Sidebar';
import { settingsFixture } from './fixtures/settings';
import { tree } from './fixtures/projects';
import { mockFetch, type RouteHandler } from './setup';

const archivedRow = { id: 'p3', slug: 'old', name: 'Old', color: null, status: 'done', archivedAt: '2026-11-10T09:00:00.000Z', tasks: 7, milestones: 2 };
const overview = { archived: [archivedRow], count: 1 };
const empty = { archived: [], count: 0 };

const milestone = (o: Record<string, unknown>) => ({ projectId: 'p1', description: null, status: 'active', color: '#6E7CF5', start: null, due: null, ord: 0, tasks: [], ...o });
const alpha = {
  ...tree,
  milestones: [milestone({ id: 'm1', name: 'M1 · Core', start: '2026-11-20', due: '2026-12-01' }), milestone({ id: 'm2', name: 'M2 · Launch', color: '#D9892B', due: '2026-12-12' })],
};
const oldTree = { ...tree, project: { ...tree.project, id: 'p3', slug: 'old', name: 'Old', status: 'done', archivedAt: '2026-11-10T09:00:00.000Z' }, milestones: [] };
/** The archived project reads only with `?archived=1`, like the engine. */
const oldRoute = ({ url }: { url: string }) => (url.includes('archived=1') ? oldTree : Response.json({ error: { code: 'not_found', message: 'Project not found' } }, { status: 404 }));

function mount(ui: ReactNode, path = '/', searchPath = '') {
  const { hook, searchHook, history } = memoryLocation({ path, searchPath, record: true });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <Router hook={hook} searchHook={searchHook}>
        {ui}
      </Router>
    </QueryClientProvider>,
  );
  return { history };
}

type Fn = ReturnType<typeof mockFetch>;
const callsTo = (fn: Fn, method: string, path: string) =>
  fn.mock.calls.filter(([u, i]) => new URL(String(u), 'http://x').pathname === path && (i?.method ?? 'GET') === method).map(([, i]) => (i?.body ? JSON.parse(String(i.body)) : undefined));

describe('Sidebar', () => {
  it('shows Archived with its count and no Paused', async () => {
    mockFetch({ '/api/projects': [], '/api/inbox': { count: 0, items: [] }, '/api/overview': overview });
    mount(<Sidebar onSearch={() => {}} onNewProject={() => {}} />);
    const link = await screen.findByRole('link', { name: /Archived/ });
    await waitFor(() => expect(link).toHaveTextContent('Archived1'));
    expect(link).toHaveAttribute('href', '/archive');
    expect(screen.queryByText(/Paused/)).toBeNull();
  });

  it('lists every non-archived project, so a done or dropped one stays reachable', async () => {
    const done = { id: 'p9', slug: 'shipped', name: 'Shipped', color: null, status: 'done', progress: 100, tasks: { total: 3, done: 3 }, nextMilestone: null };
    const fn = mockFetch({ '/api/projects': [done], '/api/inbox': { count: 0, items: [] }, '/api/overview': empty });
    mount(<Sidebar onSearch={() => {}} onNewProject={() => {}} />);
    expect(await screen.findByRole('link', { name: /Shipped/ })).toHaveAttribute('href', '/p/shipped/timeline');
    const urls = fn.mock.calls.map(([u]) => String(u)).filter((u) => u.includes('/api/projects'));
    expect(urls).toContain('/api/projects?status=all');
  });
});

describe('Archived page', () => {
  it('empty state is the single line "Nothing archived"', async () => {
    mockFetch({ '/api/overview': empty });
    mount(<Archived />);
    expect(await screen.findByRole('heading', { name: /Archived/ })).toBeInTheDocument();
    const line = await screen.findByText('Nothing archived');
    const body = document.querySelector('.gp-page__body') as HTMLElement;
    expect(body.textContent).toBe('Nothing archived');
    expect(line.querySelector('svg')).toBeNull();
    expect(screen.queryByText(/Paused/)).toBeNull();
  });

  it('rows show counts, status, archive date and link to the read-only project', async () => {
    mockFetch({ '/api/overview': overview });
    mount(<Archived />);
    expect(await screen.findByText('7 tasks · 2 milestones')).toBeInTheDocument();
    expect(screen.getByText('Archived Nov 10')).toBeInTheDocument();
    expect(screen.getByText('Done')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Old' })).toHaveAttribute('href', '/p/old?archived=1');
    expect(screen.getByRole('heading', { name: /Archived/ })).toHaveTextContent('Archived1');
  });

  it('writes 1 task · 1 milestone in the singular', async () => {
    mockFetch({ '/api/overview': { archived: [{ ...archivedRow, tasks: 1, milestones: 1, status: 'dropped' }], count: 1 } });
    mount(<Archived />);
    expect(await screen.findByText('1 task · 1 milestone')).toBeInTheDocument();
    expect(screen.getByText('Dropped')).toBeInTheDocument();
  });

  it('Unarchive posts /api/restore', async () => {
    const fn = mockFetch({ '/api/overview': overview, 'POST /api/restore': { ok: true } });
    mount(<Archived />);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Unarchive Old' }));
    await waitFor(() => expect(callsTo(fn, 'POST', '/api/restore')).toEqual([{ entity: 'project', id: 'p3' }]));
  });
});

function app(path: string, searchPath = '', extra: Record<string, RouteHandler> = {}) {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const fn = mockFetch({
    '/api/projects': [],
    '/api/inbox': { count: 0, items: [] },
    '/api/overview': overview,
    '/api/settings': settingsFixture,
    '/api/projects/old': oldRoute,
    'POST /api/restore': { ok: true },
    ...extra,
  });
  return { fn, ...mount(<App />, path, searchPath) };
}

describe('Archived project', () => {
  it('a row opens the project read-only: banner, no + menu', async () => {
    const { history } = app('/archive');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('link', { name: 'Old' }));
    expect(history.at(-1)).toBe('/p/old?archived=1');
    const banner = await screen.findByRole('status', { name: 'Archived' });
    expect(banner).toHaveTextContent('Archived Nov 10 · read-only');
    expect(within(banner).getByRole('button', { name: 'Unarchive' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New' })).toBeNull();
  });

  it('the banner Unarchive posts /api/restore and opens the live project', async () => {
    const { fn, history } = app('/p/old', 'archived=1');
    const banner = await screen.findByRole('status', { name: 'Archived' });
    await userEvent.setup().click(within(banner).getByRole('button', { name: 'Unarchive' }));
    await waitFor(() => expect(callsTo(fn, 'POST', '/api/restore')).toEqual([{ entity: 'project', id: 'p3' }]));
    await waitFor(() => expect(history.at(-1)).toBe('/p/old/timeline'));
  });

  it('opens read-only even without the query flag once the overview says it is archived', async () => {
    app('/p/old/list');
    expect(await screen.findByRole('status', { name: 'Archived' })).toBeInTheDocument();
  });

  it('the title menu offers Unarchive and Delete…', async () => {
    app('/p/old', 'archived=1');
    const user = userEvent.setup();
    await screen.findByRole('status', { name: 'Archived' });
    await user.click(screen.getByRole('button', { name: 'Old' }));
    expect(screen.getByRole('menuitem', { name: 'Unarchive' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Archive' })).toBeNull();
    await user.click(screen.getByRole('menuitem', { name: 'Delete…' }));
    expect(screen.getByRole('dialog', { name: 'Delete Old?' })).toBeInTheDocument();
  });

  it('a 409 "Project is archived" shows its own message on the shared error line', () => {
    expect(errorLine({ code: 'conflict', message: 'Project is archived — unarchive it first' })).toBe('Project is archived — unarchive it first');
    expect(errorLine({ code: 'conflict', message: 'stale' })).toBe('Changed since — reload to see the latest');
  });
});

describe('Project settings', () => {
  it('has a Danger zone and no Pause', async () => {
    mockFetch({ '/api/projects/alpha': alpha });
    mount(<ProjectSettings slug="alpha" />);
    const zone = await screen.findByRole('region', { name: 'Danger zone' });
    expect(within(zone).getByText('Archive project')).toBeInTheDocument();
    expect(within(zone).getByRole('button', { name: 'Archive' })).toBeInTheDocument();
    expect(within(zone).getByText('Delete project')).toBeInTheDocument();
    expect(within(zone).getByRole('button', { name: 'Delete…' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pause|Resume/ })).toBeNull();
    expect(screen.queryByText('Paused')).toBeNull();
  });

  it('an archived project offers Unarchive in the Danger zone', async () => {
    const fn = mockFetch({ '/api/overview': overview, '/api/projects/old': oldRoute, 'POST /api/restore': { ok: true } });
    mount(<ProjectSettings slug="old" />, '/p/old/settings', 'archived=1');
    const zone = await screen.findByRole('region', { name: 'Danger zone' });
    await userEvent.setup().click(within(zone).getByRole('button', { name: 'Unarchive' }));
    await waitFor(() => expect(callsTo(fn, 'POST', '/api/restore')).toEqual([{ entity: 'project', id: 'p3' }]));
  });

  it('Delete stays disabled until the exact name is typed, then deletes and goes Home', async () => {
    const fn = mockFetch({ '/api/projects/alpha': alpha, 'DELETE /api/projects/alpha': { ok: true } });
    const { history } = mount(<ProjectSettings slug="alpha" />, '/p/alpha/settings');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Delete…' }));
    const sheet = screen.getByRole('dialog', { name: 'Delete Alpha?' });
    expect(within(sheet).getByText('This deletes the project, its milestones, tasks and history for good. Backups keep a copy for up to 30 days.')).toBeInTheDocument();
    const input = within(sheet).getByRole('textbox', { name: 'Type the project name to confirm' });
    expect(input).toHaveAttribute('placeholder', 'Alpha');
    const del = within(sheet).getByRole('button', { name: 'Delete project' });
    expect(del).toBeDisabled();
    await user.type(input, 'alpha');
    expect(del).toBeDisabled();
    await user.clear(input);
    await user.type(input, 'Alpha');
    expect(del).toBeEnabled();
    await user.click(del);
    await waitFor(() => expect(callsTo(fn, 'DELETE', '/api/projects/alpha')).toEqual([{ confirm: 'Alpha' }]));
    await waitFor(() => expect(history.at(-1)).toBe('/'));
  });

  it('Milestones: header row, colour diamond, name, start and due', async () => {
    mockFetch({ '/api/projects/alpha': alpha });
    mount(<ProjectSettings slug="alpha" />);
    const panel = await screen.findByRole('region', { name: 'Milestones' });
    const head = panel.querySelector('.ps-ms__head') as HTMLElement;
    expect([...head.children].map((c) => c.textContent)).toEqual(['', 'Name', 'Start', 'Due']);
    expect(within(panel).getByRole('button', { name: 'Colour of M1 · Core' }).closest('.ps-ms__colour')).not.toBeNull();
    expect(within(panel).getByRole('textbox', { name: 'Name of M1 · Core' })).toHaveValue('M1 · Core');
    expect(within(panel).getByRole('group', { name: 'Start of M1 · Core' })).toBeInTheDocument();
    expect(within(panel).getByRole('group', { name: 'Due of M2 · Launch' })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Add milestone' })).toBeInTheDocument();
  });

  it('a start after the due shows the engine message under the field', async () => {
    const fn = mockFetch({
      '/api/projects/alpha': alpha,
      'PATCH /api/milestones/m1': () => Response.json({ error: { code: 'invalid', message: 'Start must be on or before the due date' } }, { status: 400 }),
    });
    mount(<ProjectSettings slug="alpha" />);
    const start = await screen.findByRole('group', { name: 'Start of M1 · Core' });
    await userEvent.setup().click(within(start).getByRole('button', { name: 'Next day' }));
    await waitFor(() => expect(callsTo(fn, 'PATCH', '/api/milestones/m1')).toEqual([{ start: '2026-11-21' }]));
    expect(await screen.findByText('Start must be on or before the due date')).toBeInTheDocument();
  });

  it('renames a milestone on Enter and adds one from the bottom row', async () => {
    const fn = mockFetch({ '/api/projects/alpha': alpha, 'PATCH /api/milestones/m2': {}, 'POST /api/projects/alpha/milestones': {} });
    mount(<ProjectSettings slug="alpha" />);
    const user = userEvent.setup();
    const name = await screen.findByRole('textbox', { name: 'Name of M2 · Launch' });
    await user.clear(name);
    await user.type(name, 'M2 · Ship{Enter}');
    await waitFor(() => expect(callsTo(fn, 'PATCH', '/api/milestones/m2')).toEqual([{ name: 'M2 · Ship' }]));
    await user.click(screen.getByRole('button', { name: 'Add milestone' }));
    await user.type(screen.getByRole('textbox', { name: 'New milestone' }), 'M3{Enter}');
    await waitFor(() => expect(callsTo(fn, 'POST', '/api/projects/alpha/milestones')).toEqual([{ name: 'M3' }]));
  });
});

describe('App settings', () => {
  it('no longer offers Show paused projects', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    mockFetch({ '/api/settings': settingsFixture, '/api/info': { port: 4747, configuredPort: 4747 }, '/api/agents': [] });
    mount(<AppSettings />);
    expect(await screen.findByText('Show weekends on timelines')).toBeInTheDocument();
    expect(screen.queryByText('Show paused projects')).toBeNull();
  });
});

describe('Archived project is read-only everywhere', () => {
  it('mod+n opens no New task form', async () => {
    app('/p/old', 'archived=1');
    await screen.findByRole('status', { name: 'Archived' });
    fireEvent.keyDown(document.body, { key: 'n', ctrlKey: true });
    fireEvent.keyDown(document.body, { key: 'n', metaKey: true });
    expect(screen.queryByRole('complementary', { name: 'Details' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Create task' })).toBeNull();
  });

  it('the empty timeline offers no New task or New milestone', async () => {
    app('/p/old', 'archived=1');
    await screen.findByRole('status', { name: 'Archived' });
    expect(await screen.findByText('No tasks yet')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New task' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'New milestone' })).toBeNull();
  });

  it('a pane link to New task or New milestone renders nothing', async () => {
    app('/p/old', 'archived=1&new=task');
    await screen.findByRole('status', { name: 'Archived' });
    expect(screen.queryByRole('complementary', { name: 'Details' })).toBeNull();
    cleanup();
    app('/p/old', 'archived=1&new=milestone');
    await screen.findByRole('status', { name: 'Archived' });
    expect(screen.queryByRole('complementary', { name: 'Details' })).toBeNull();
  });
});
