import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Route, Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isTab } from '../src/app/routes';
import { ListTab } from '../src/screens/project/ListTab';
import { TimelineTab } from '../src/screens/project/TimelineTab';
import { ProjectScreen } from '../src/screens/project/ProjectScreen';
import { Pane } from '../src/pane/Pane';
import { areaOptions } from '../src/pane/Details';
import { Toaster } from '../src/ui/Toaster';
import { mockFetch } from './setup';
import { day, projectTree, settings, tasks } from './fixtures/project';

function setup(path = '/p/ship/timeline', searchPath = '') {
  const fetchMock = mockFetch({ '/api/projects/ship': projectTree, '/api/settings': settings });
  const loc = memoryLocation({ path, searchPath, record: true });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <Router hook={loc.hook} searchHook={loc.searchHook}>
        <Route path="/p/:slug/:tab?">{(p) => <ProjectScreen slug={p.slug!} tab={isTab(p.tab) ? p.tab : 'timeline'} />}</Route>
      </Router>
    </QueryClientProvider>,
  );
  return { ...loc, fetchMock };
}

const last = (h: string[] | undefined) => h![h!.length - 1];

beforeEach(() => {
  localStorage.clear();
});

describe('Project screen header', () => {
  it('title menu lists Settings, repository, vault note and Archive', async () => {
    setup();
    const title = await screen.findByRole('button', { name: 'Ship it' });
    fireEvent.click(title);
    const menu = screen.getByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: 'Settings' })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Open repository' })).toHaveAttribute('href', 'https://github.com/acme/ship');
    expect(within(menu).getByRole('menuitem', { name: 'Open vault note' })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Archive' })).toBeInTheDocument();
  });

  it('switching tabs updates the path and keeps the pane query', async () => {
    const { history } = setup('/p/ship/timeline', 'task=t-spec');
    await screen.findByRole('button', { name: 'Ship it' });
    fireEvent.click(screen.getByRole('radio', { name: 'List' }));
    expect(last(history)).toBe('/p/ship/list?task=t-spec');
    await screen.findByRole('region', { name: 'List' });
  });

  it('the + menu opens New task on the first open milestone, or New milestone', async () => {
    const { history } = setup();
    await screen.findByRole('button', { name: 'Ship it' });
    fireEvent.click(screen.getByRole('button', { name: 'New' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'New task' }));
    expect(last(history)).toBe('/p/ship/timeline?new=task&milestone=m1');
    fireEvent.click(screen.getByRole('button', { name: 'New' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'New milestone' }));
    expect(last(history)).toBe('/p/ship/timeline?new=milestone');
  });
});

describe('Project toolbar', () => {
  it('the timeline opens at the Default zoom setting', async () => {
    mockFetch({ '/api/projects/ship': projectTree, '/api/settings': { ...settings, timeline_zoom: 'month' } });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const loc = memoryLocation({ path: '/p/ship/timeline' });
    render(
      <QueryClientProvider client={qc}>
        <Router hook={loc.hook} searchHook={loc.searchHook}>
          <Route path="/p/:slug/:tab?">{(p) => <ProjectScreen slug={p.slug!} tab={isTab(p.tab) ? p.tab : 'timeline'} />}</Route>
        </Router>
      </QueryClientProvider>,
    );
    const zoom = await screen.findByRole('radiogroup', { name: 'Zoom' });
    await waitFor(() => expect(within(zoom).getByRole('radio', { name: 'Month' })).toHaveAttribute('aria-checked', 'true'));
  });

  it('the timeline offers Day, Week and Month zoom; Group by lives in the Filters popover', async () => {
    setup();
    await screen.findByRole('button', { name: 'Ship it' });
    const zoom = screen.getByRole('radiogroup', { name: 'Zoom' });
    expect(within(zoom).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Day', 'Week', 'Month']);
    expect(within(zoom).getByRole('radio', { name: 'Week' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByRole('button', { name: /^Group by/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument();
  });

  it('the Updates tab puts its All/Agents/You filter in the header and drops zoom', async () => {
    setup('/p/ship/updates');
    await screen.findByRole('button', { name: 'Ship it' });
    expect(screen.getByRole('radiogroup', { name: 'Filter updates' })).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Zoom' })).toBeNull();
  });

  it('the title is a menu button with a chevron and the name is not clipped by a max width', async () => {
    setup();
    const title = await screen.findByRole('button', { name: 'Ship it' });
    expect(title).toHaveClass('pj-title');
    expect(title.querySelector('.pj-title__chev svg')).not.toBeNull();
    expect(title.closest('h1')).not.toBeNull();
  });
});

describe('Timeline tab', () => {
  it('renders a risk bar for the late task and a bad arrow', async () => {
    setup();
    await screen.findByRole('region', { name: 'Timeline' });
    const late = await waitFor(() => {
      const el = document.querySelector(`[data-bar="${tasks.release.id}"]`);
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    expect(late).toHaveClass('is-risk');
    expect(document.querySelector(`[data-bar="${tasks.spec.id}"]`)).not.toHaveClass('is-risk');
    expect(document.querySelector(`[data-link="${tasks.spec.id}>${tasks.review.id}"]`)).toHaveAttribute('data-bad', 'true');
  });

  it('groups by milestone and collapses a group, remembering it', async () => {
    setup();
    await waitFor(() => expect(document.querySelector('.tl-group')).not.toBeNull());
    const alpha = screen.getByRole('button', { name: 'Collapse Alpha' });
    expect(document.querySelector(`[data-bar="${tasks.spec.id}"]`)).not.toBeNull();
    fireEvent.click(alpha);
    expect(document.querySelector(`[data-bar="${tasks.spec.id}"]`)).toBeNull();
    expect(JSON.parse(localStorage.getItem('gameplan.timeline.collapsed.ship')!)).toEqual(['m1']);
  });

  it('opening a bar sets ?task=', async () => {
    const { history } = setup();
    await screen.findByRole('region', { name: 'Timeline' });
    const bar = await waitFor(() => {
      const el = document.querySelector(`[data-bar="${tasks.spec.id}"]`);
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    fireEvent.click(bar);
    expect(last(history)).toBe('/p/ship/timeline?task=t-spec');
  });
});

describe('Timeline tab layout', () => {
  it('carries the milestone on its group row: due date, diamond, no separate Milestone row', async () => {
    setup();
    await waitFor(() => expect(document.querySelector('.tl-group')).not.toBeNull());
    const group = document.querySelector('.tl-group') as HTMLElement;
    expect(group.querySelector('.tl-group-due')).not.toBeNull();
    expect(document.querySelector('[data-milestone="m1"]')).not.toBeNull();
    expect([...document.querySelectorAll('[data-row-label]')].map((e) => e.textContent)).not.toContain('Milestone');
  });

  it('fills task bars with the area colour, strips them with the milestone colour, and flags a task ending after its milestone', async () => {
    const m1 = projectTree.milestones[0]!;
    const due = new Date(Date.parse(tasks.spec.end!) - 86_400_000).toISOString().slice(0, 10);
    const tree = { ...projectTree, milestones: [{ ...m1, color: '#D9892B', due }, ...projectTree.milestones.slice(1)] };
    mockFetch({ '/api/projects/ship': tree, '/api/settings': settings });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <TimelineTab slug="ship" />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(document.querySelector(`[data-bar="${tasks.spec.id}"]`)).not.toBeNull());
    const bar = document.querySelector(`[data-bar="${tasks.spec.id}"]`) as HTMLElement;
    expect(bar.style.getPropertyValue('--bar-fill')).toBe('#3FA796');
    expect(bar.style.getPropertyValue('--bar-strip')).toBe('#D9892B');
    expect(bar).toHaveClass('is-risk');
    expect(document.querySelector(`[data-risk-line="${tasks.spec.id}"]`)).not.toBeNull();
    expect(document.querySelector('[data-milestone="m1"]')).toHaveClass('is-risk');
  });

  it('an area without a stored colour fills the bar with the same palette colour the task pane shows, not the milestone colour', async () => {
    const m1 = projectTree.milestones[0]!;
    const bare = { id: 'a-t2', name: 'Test2', color: null };
    const withArea = { ...tasks.spec, area: bare, areaId: 'a-t2' };
    const tree = {
      ...projectTree,
      project: { ...projectTree.project, areas: [...projectTree.project.areas, { ...projectTree.project.areas[0]!, ...bare, ord: 1, tasks: 1 }] },
      milestones: [{ ...m1, color: '#6E7CF5', tasks: m1.tasks.map((t) => (t.id === tasks.spec.id ? withArea : t)) }, ...projectTree.milestones.slice(1)],
    };
    mockFetch({ '/api/projects/ship': tree, '/api/settings': settings });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <TimelineTab slug="ship" />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(document.querySelector(`[data-bar="${tasks.spec.id}"]`)).not.toBeNull());
    const bar = document.querySelector(`[data-bar="${tasks.spec.id}"]`) as HTMLElement;
    const shown = areaOptions(tree.project.areas).find((o) => o.value === 'Test2')!.swatch;
    expect(shown).toBe('#D9892B');
    expect(bar.style.getPropertyValue('--bar-fill')).toBe(shown);
    expect(bar.style.getPropertyValue('--bar-strip')).toBe('#6E7CF5');
  });

  it('a task without an area fills its bar with the milestone colour', async () => {
    const m1 = projectTree.milestones[0]!;
    const noArea = { ...tasks.spec, area: null, areaId: null };
    const tree = { ...projectTree, milestones: [{ ...m1, color: '#D9892B', tasks: m1.tasks.map((t) => (t.id === tasks.spec.id ? noArea : t)) }, ...projectTree.milestones.slice(1)] };
    mockFetch({ '/api/projects/ship': tree, '/api/settings': settings });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <TimelineTab slug="ship" />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(document.querySelector(`[data-bar="${tasks.spec.id}"]`)).not.toBeNull());
    const bar = document.querySelector(`[data-bar="${tasks.spec.id}"]`) as HTMLElement;
    expect(bar.style.getPropertyValue('--bar-fill')).toBe('#D9892B');
    expect(bar.style.getPropertyValue('--bar-strip')).toBe('#D9892B');
  });

  it('marks the open task row and bar as selected', async () => {
    setup('/p/ship/timeline', 'task=t-spec');
    await waitFor(() => expect(document.querySelector(`[data-bar="${tasks.spec.id}"]`)).toHaveClass('is-selected'));
    expect(document.querySelectorAll('.tl-rowlabel.is-selected')).toHaveLength(1);
  });

  it('with milestones but no tasks it shows the milestones and no empty card', async () => {
    const onlyMilestones = { ...projectTree, milestones: projectTree.milestones.map((m) => ({ ...m, tasks: [] })) };
    mockFetch({ '/api/projects/ship': onlyMilestones, '/api/settings': settings });
    const loc = memoryLocation({ path: '/p/ship/timeline', record: true });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <Router hook={loc.hook} searchHook={loc.searchHook}>
          <TimelineTab slug="ship" />
        </Router>
      </QueryClientProvider>,
    );
    expect((await screen.findAllByText(projectTree.milestones[0]!.name)).length).toBeGreaterThan(0);
    expect(screen.queryByText('No tasks yet')).toBeNull();
    expect(document.querySelector('.tl-empty-card')).toBeNull();
  });

  it('with no tasks it keeps the grid and offers New task and New milestone on a card', async () => {
    const empty = { ...projectTree, milestones: [] };
    mockFetch({ '/api/projects/ship': empty, '/api/settings': settings });
    const loc = memoryLocation({ path: '/p/ship/timeline', record: true });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <Router hook={loc.hook} searchHook={loc.searchHook}>
          <TimelineTab slug="ship" />
        </Router>
      </QueryClientProvider>,
    );
    expect(await screen.findByText('No tasks yet')).toBeInTheDocument();
    expect(document.querySelectorAll('.tl-tick').length).toBeGreaterThan(3);
    expect(document.querySelector('.tl-today-line')).not.toBeNull();
    expect(document.querySelector('.tl-empty-card')).not.toBeNull();
    expect(document.querySelector('.tl-empty-sausage')).not.toBeNull();
    expect(document.querySelector('.tl-empty-rhombus')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'New task' }));
    expect(last(loc.history)).toBe('/p/ship/timeline?new=task');
    fireEvent.click(screen.getByRole('button', { name: 'New milestone' }));
    expect(last(loc.history)).toBe('/p/ship/timeline?new=milestone');
  });
});

describe('List tab', () => {
  it('shows a Review pill with the review tone, AI chip and group headings', async () => {
    setup('/p/ship/list');
    const row = (await screen.findByText('Review the API')).closest('tr')!;
    expect(within(row).getByText('Review').closest('.gp-chip')).toHaveClass('gp-chip--review', 'gp-chip--dot');
    expect(within(row).getByText('AI')).toBeInTheDocument();
    expect(screen.getByText('Alpha')).toBeInTheDocument();
    expect(screen.getByText(/1 \/ 5$/)).toBeInTheDocument();
    const done = screen.getByText('Write the docs').closest('tr')!;
    expect(within(done).getByText('Done').closest('.gp-chip')).toHaveClass('gp-chip--ok');
  });

  it('has one sortable Dates column, a "To-do" column and a table role', async () => {
    setup('/p/ship/list');
    await screen.findByText('Review the API');
    const table = screen.getByRole('table', { name: 'Tasks' });
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Task', 'Area', 'Dates', 'To-do', 'Status', 'Priority', 'Deliverables']);
    expect(within(table).getByRole('columnheader', { name: 'Dates' })).toHaveAttribute('aria-sort', 'ascending');
  });

  it('sorting by Dates reverses the order on the second click', async () => {
    setup('/p/ship/list');
    await screen.findByText('Review the API');
    const titles = () =>
      within(screen.getAllByRole('rowgroup')[1]!)
        .getAllByRole('button')
        .filter((b) => b.classList.contains('pl-title'))
        .map((b) => b.textContent);
    expect(titles()).toEqual(['Signed npm release', 'Draft the spec', 'Review the API']);
    fireEvent.click(screen.getByRole('button', { name: 'Dates' }));
    expect(titles()).toEqual(['Review the API', 'Draft the spec', 'Signed npm release']);
    expect(screen.getByRole('columnheader', { name: 'Dates' })).toHaveAttribute('aria-sort', 'descending');
  });

  it('writes a task range as "Nov 18 – Nov 25", the to-do bar as "1 / 2", and leaves deliverables blank at 0', async () => {
    setup('/p/ship/list');
    const spec = (await screen.findByText('Draft the spec')).closest('tr')!;
    expect(within(spec).getByText(/\w{3} \d+ – \w{3} \d+/)).toBeInTheDocument();
    expect(within(spec).getByText('1 / 2')).toBeInTheDocument();
    expect(within(spec).getByText('Backend')).toBeInTheDocument();
    expect(spec.querySelector('.pl-area__swatch')).not.toBeNull();
    expect(spec.querySelector('.pl-col-num')).toBeEmptyDOMElement();
    const release = screen.getByText('Signed npm release').closest('tr')!;
    expect(release.querySelector('.pl-col-num')).toHaveTextContent('2');
  });

  it('milestone groups collapse with a chevron; a group shows its task count when closed', async () => {
    setup('/p/ship/list');
    await screen.findByText('Review the API');
    const alpha = screen.getByRole('button', { name: 'Collapse Alpha' });
    expect(alpha).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(alpha);
    expect(screen.queryByText('Review the API')).toBeNull();
    expect(screen.getByRole('button', { name: 'Expand Alpha' })).toHaveTextContent('3 tasks');
    fireEvent.click(screen.getByRole('button', { name: 'Expand Alpha' }));
    expect(screen.getByText('Review the API')).toBeInTheDocument();
  });

  it('a done milestone starts closed and reads "done"', async () => {
    const done = {
      ...projectTree,
      milestones: [{ ...projectTree.milestones[0]!, status: 'done' }, projectTree.milestones[1]!],
    };
    mockFetch({ '/api/projects/ship': done, '/api/settings': settings });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ListTab slug="ship" />
      </QueryClientProvider>,
    );
    const toggle = await screen.findByRole('button', { name: 'Expand Alpha' });
    expect(toggle).toHaveTextContent('done');
    expect(screen.queryByText('Review the API')).toBeNull();
    expect(screen.getByText('Write the docs')).toBeInTheDocument();
  });

  it('clicking a row sets ?task=', async () => {
    const { history } = setup('/p/ship/list');
    fireEvent.click(await screen.findByText('Draft the spec'));
    expect(last(history)).toBe('/p/ship/list?task=t-spec');
  });

  it('shows an empty state with a New task button when there are no tasks', async () => {
    const empty = { ...projectTree, milestones: projectTree.milestones.map((m) => ({ ...m, tasks: [] })) };
    const fetchMock = mockFetch({ '/api/projects/ship': empty, '/api/settings': settings });
    const loc = memoryLocation({ path: '/p/ship/list', record: true });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <Router hook={loc.hook} searchHook={loc.searchHook}>
          <ListTab slug="ship" />
        </Router>
      </QueryClientProvider>,
    );
    expect(fetchMock).toBeDefined();
    expect(await screen.findByText('No tasks yet')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'New task' }));
    expect(last(loc.history)).toBe('/p/ship/list?new=task&milestone=m1');
  });
});

describe('Timeline collapse state per project', () => {
  it('reloads collapsed groups when the slug changes and never writes A under B', async () => {
    localStorage.setItem('gameplan.timeline.collapsed.other', JSON.stringify(['m2']));
    mockFetch({ '/api/projects/ship': projectTree, '/api/projects/other': projectTree, '/api/settings': settings });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <TimelineTab slug="ship" />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(document.querySelector('.tl-group')).not.toBeNull());
    fireEvent.click(document.querySelector('.tl-gchev') as HTMLElement);
    expect(JSON.parse(localStorage.getItem('gameplan.timeline.collapsed.ship')!)).toEqual(['m1']);
    rerender(
      <QueryClientProvider client={qc}>
        <TimelineTab slug="other" />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(document.querySelectorAll('.tl-gchev[aria-expanded="false"]')).toHaveLength(1));
    expect(document.querySelector('.tl-gchev[aria-expanded="false"]')).toHaveAttribute('aria-label', 'Expand Launch');
    fireEvent.click(document.querySelector('.tl-gchev') as HTMLElement);
    expect(JSON.parse(localStorage.getItem('gameplan.timeline.collapsed.other')!)).toEqual(['m2', 'm1']);
    expect(JSON.parse(localStorage.getItem('gameplan.timeline.collapsed.ship')!)).toEqual(['m1']);
  });
});

describe('Archive from the title menu', () => {
  it('stays put and keeps the sheet when the archive fails', async () => {
    const { history } = setup();
    mockFetch({
      '/api/projects/ship': projectTree,
      '/api/settings': settings,
      'POST /api/archive': () => Response.json({ error: { code: 'forbidden', message: 'nope' } }, { status: 403 }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Ship it' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Archive' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Archive' }));
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
    await new Promise((r) => setTimeout(r, 20));
    expect(last(history)).toBe('/p/ship/timeline');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('goes home after the archive succeeds', async () => {
    const { history } = setup();
    mockFetch({ '/api/projects/ship': projectTree, '/api/settings': settings, 'POST /api/archive': { ok: true } });
    fireEvent.click(await screen.findByRole('button', { name: 'Ship it' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Archive' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Archive' }));
    await waitFor(() => expect(last(history)).toBe('/'));
  });
});

describe('Group rows, group pane, focus and Today (QA round 1)', () => {
  const m1 = projectTree.milestones[0]!;
  const tree = {
    ...projectTree,
    milestones: [{ ...m1, color: '#6E7CF5', start: day(-6), tasksDone: 1, tasksTotal: 6, taskPct: 17 }, ...projectTree.milestones.slice(1)],
  };

  function mountWithPane(searchPath = '', ms1: { start?: string } = {}) {
    const fetchMock = mockFetch({
      '/api/projects/ship': { ...tree, milestones: tree.milestones.map((m) => (m.id === 'm1' ? { ...m, ...ms1 } : m)) },
      '/api/settings': settings,
      'POST /api/archive': { ok: true },
      'POST /api/restore': { ok: true },
      'POST /api/milestones/m1/tasks': (r: { body: { title: string } }) => ({ id: 't-new', title: r.body.title }),
    });
    const loc = memoryLocation({ path: '/p/ship/timeline', searchPath, record: true });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <Router hook={loc.hook} searchHook={loc.searchHook}>
          <Route path="/p/:slug/:tab?">
            {(p) => (
              <>
                <ProjectScreen slug={p.slug!} tab={isTab(p.tab) ? p.tab : 'timeline'} />
                <Pane slug={p.slug!} />
              </>
            )}
          </Route>
        </Router>
      </QueryClientProvider>,
    );
    return { ...loc, fetchMock };
  }
  const posts = (f: ReturnType<typeof mockFetch>, path: string) =>
    f.mock.calls.filter(([u, init]) => new URL(String(u), 'http://x').pathname === path && init?.method === 'POST').map(([, init]) => JSON.parse(String(init!.body)));

  it('the milestone group draws its progress line from taskPct', async () => {
    mountWithPane();
    const line = await waitFor(() => {
      const el = document.querySelector('[data-group-line="m1"]');
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    expect((line.querySelector('[data-group-fill]') as HTMLElement).style.width).toBe('17%');
  });

  it('collapsing keeps the line and diamond and shows the task count with the due date', async () => {
    mountWithPane();
    fireEvent.click(await screen.findByRole('button', { name: 'Collapse Alpha' }));
    expect(document.querySelector(`[data-bar="${tasks.spec.id}"]`)).toBeNull();
    expect(document.querySelector('[data-group-line="m1"]')).not.toBeNull();
    expect(document.querySelector('[data-milestone="m1"]')).not.toBeNull();
    expect(document.querySelector('.tl-group-due')?.textContent).toMatch(/^3 tasks · /);
  });

  it('clicking the group name opens the milestone in the pane with its tasks and a quick task form', async () => {
    const { history } = mountWithPane();
    fireEvent.click(await screen.findByRole('button', { name: 'Alpha' }));
    expect(last(history)).toBe('/p/ship/timeline?milestone=m1');
    const pane = await screen.findByRole('complementary', { name: 'Details' });
    expect(await within(pane).findByText('1 of 6 tasks · 17%')).toBeInTheDocument();
    expect(within(pane).getByText('Milestone')).toBeInTheDocument();
    const list = within(pane).getByRole('region', { name: 'Tasks' });
    expect(within(list).getAllByRole('button').map((b) => b.textContent)).toEqual([
      expect.stringMatching(/^Draft the spec/),
      expect.stringMatching(/^Signed npm release/),
      expect.stringMatching(/^Review the API/),
    ]);
    expect(within(pane).getByRole('button', { name: 'Add task' })).toBeInTheDocument();
    expect(within(pane).getByRole('textbox', { name: 'Task name' })).toHaveAttribute('placeholder', 'Task name');
  });

  it('quick task depends on the latest-ending task by default and dates follow the length', async () => {
    const { fetchMock } = mountWithPane('milestone=m1');
    const pane = await screen.findByRole('complementary', { name: 'Details' });
    const name = await within(pane).findByRole('textbox', { name: 'Task name' });
    expect(within(pane).getByRole('button', { name: 'Depends on: Review the API' })).toBeInTheDocument();
    fireEvent.change(name, { target: { value: 'Post to HN' } });
    fireEvent.click(within(pane).getByRole('radio', { name: '7d' }));
    fireEvent.click(within(pane).getByRole('button', { name: 'Add task' }));
    await waitFor(() => expect(posts(fetchMock, '/api/milestones/m1/tasks')).toEqual([{ title: 'Post to HN', start: day(10), end: day(16), after: ['t-review'] }]));
    await waitFor(() => expect(name).toHaveValue(''));
    expect(document.activeElement).toBe(name);
  });

  it('quick task with no dependency starts at max(milestone start, today)', async () => {
    const { fetchMock } = mountWithPane('milestone=m1');
    const pane = await screen.findByRole('complementary', { name: 'Details' });
    const name = await within(pane).findByRole('textbox', { name: 'Task name' });
    fireEvent.click(within(pane).getByRole('button', { name: 'Depends on: Review the API' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'None' }));
    fireEvent.change(name, { target: { value: 'Solo' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    await waitFor(() => expect(posts(fetchMock, '/api/milestones/m1/tasks')).toEqual([{ title: 'Solo', start: day(0), end: day(0) }]));
  });

  it('quick task from an area starts at the chosen milestone start when it is later than today', async () => {
    const { fetchMock } = mountWithPane('area=a-be', { start: day(5) });
    const pane = await screen.findByRole('complementary', { name: 'Details' });
    const name = await within(pane).findByRole('textbox', { name: 'Task name' });
    fireEvent.click(within(pane).getByRole('button', { name: /^Depends on/ }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'None' }));
    fireEvent.change(name, { target: { value: 'Later' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    await waitFor(() => expect(posts(fetchMock, '/api/milestones/m1/tasks')).toEqual([expect.objectContaining({ title: 'Later', start: day(5), end: day(5) })]));
  });

  it('quick task from an area posts the area name, not its id', async () => {
    const { fetchMock } = mountWithPane('area=a-be');
    const pane = await screen.findByRole('complementary', { name: 'Details' });
    const name = await within(pane).findByRole('textbox', { name: 'Task name' });
    fireEvent.change(name, { target: { value: 'Area task' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    await waitFor(() => {
      const body = fetchMock.mock.calls
        .filter(([u, init]) => /\/api\/milestones\/[^/]+\/tasks$/.test(new URL(String(u), 'http://x').pathname) && init?.method === 'POST')
        .map(([, init]) => JSON.parse(String(init!.body)));
      expect(body).toHaveLength(1);
      expect(body[0].area).toBe('Backend');
    });
  });

  it('Archive milestone closes the pane and Undo restores and reopens it', async () => {
    const { history, fetchMock } = mountWithPane('milestone=m1');
    render(<Toaster />);
    const pane = await screen.findByRole('complementary', { name: 'Details' });
    fireEvent.click(await within(pane).findByRole('button', { name: 'Archive milestone' }));
    await waitFor(() => expect(posts(fetchMock, '/api/archive')).toEqual([{ entity: 'milestone', id: 'm1' }]));
    expect(await screen.findByText('Milestone archived')).toBeInTheDocument();
    expect(last(history)).toBe('/p/ship/timeline');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(posts(fetchMock, '/api/restore')).toEqual([{ entity: 'milestone', id: 'm1' }]));
    await waitFor(() => expect(last(history)).toBe('/p/ship/timeline?milestone=m1'));
  });

  it('an area pane has no archive button', async () => {
    mountWithPane('area=a-be');
    const pane = await screen.findByRole('complementary', { name: 'Details' });
    await within(pane).findByRole('textbox', { name: 'Task name' });
    expect(within(pane).queryByRole('button', { name: /Archive/ })).toBeNull();
  });

  it('clicking a task row in the pane opens the task', async () => {
    const { history } = mountWithPane('milestone=m1');
    const pane = await screen.findByRole('complementary', { name: 'Details' });
    fireEvent.click(await within(pane).findByRole('button', { name: /Signed npm release/ }));
    expect(last(history)).toBe('/p/ship/timeline?task=t-release');
  });

  it('clicking a task label centres the bar and sets ?task=', async () => {
    const scrollTo = vi.fn();
    const orig = HTMLElement.prototype.scrollTo;
    HTMLElement.prototype.scrollTo = scrollTo as never;
    try {
      const { history } = mountWithPane();
      await waitFor(() => expect(document.querySelector(`[data-bar="${tasks.spec.id}"]`)).not.toBeNull());
      fireEvent.click(screen.getByRole('button', { name: 'Draft the spec' }));
      expect(last(history)).toBe('/p/ship/timeline?task=t-spec');
      const b = document.querySelector(`[data-bar="${tasks.spec.id}"]`) as HTMLElement;
      const centre = parseFloat(b.style.left) + parseFloat(b.style.width) / 2;
      await waitFor(() => expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ left: centre })));
    } finally {
      HTMLElement.prototype.scrollTo = orig;
    }
  });

  it('arriving with ?task= (from Home) scrolls the timeline to that task', async () => {
    const scrollTo = vi.fn();
    const orig = HTMLElement.prototype.scrollTo;
    HTMLElement.prototype.scrollTo = scrollTo as never;
    try {
      mountWithPane('task=t-spec');
      await waitFor(() => expect(document.querySelector(`[data-bar="${tasks.spec.id}"]`)).not.toBeNull());
      const b = document.querySelector(`[data-bar="${tasks.spec.id}"]`) as HTMLElement;
      const centre = parseFloat(b.style.left) + parseFloat(b.style.width) / 2;
      await waitFor(() => expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ left: centre })));
    } finally {
      HTMLElement.prototype.scrollTo = orig;
    }
  });

  it('the Today button and the t key scroll back to today', async () => {
    mountWithPane();
    await waitFor(() => expect(document.querySelector(`[data-bar="${tasks.spec.id}"]`)).not.toBeNull());
    const sc = document.querySelector('[data-timeline-scroll]') as HTMLElement;
    sc.scrollLeft = 0;
    fireEvent.click(screen.getByRole('button', { name: 'Today' }));
    const there = sc.scrollLeft;
    expect(there).toBeGreaterThan(0);
    sc.scrollLeft = 0;
    fireEvent.keyDown(window, { key: 't' });
    expect(sc.scrollLeft).toBe(there);
  });

  it('readOnly hides + and Today and turns off dragging and linking', async () => {
    mockFetch({ '/api/projects/ship': tree, '/api/settings': settings });
    const loc = memoryLocation({ path: '/p/ship/timeline', record: true });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <Router hook={loc.hook} searchHook={loc.searchHook}>
          <ProjectScreen slug="ship" tab="timeline" readOnly />
        </Router>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(document.querySelector(`[data-bar="${tasks.spec.id}"]`)).not.toBeNull());
    expect(screen.queryByRole('button', { name: 'New' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Today' })).toBeNull();
    expect(document.querySelector(`[data-bar="${tasks.spec.id}"]`)).not.toHaveClass('is-draggable');
    expect(document.querySelector('[data-link-handle]')).toBeNull();
  });

  it('an archived project group pane has no quick task and no Edit milestone', async () => {
    const archived = { ...tree, project: { ...tree.project, archivedAt: '2026-11-20T00:00:00Z' } };
    mockFetch({ '/api/projects/ship': archived, '/api/settings': settings });
    const loc = memoryLocation({ path: '/p/ship/timeline', searchPath: 'milestone=m1', record: true });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <Router hook={loc.hook} searchHook={loc.searchHook}>
          <Pane slug="ship" />
        </Router>
      </QueryClientProvider>,
    );
    const pane = await screen.findByRole('complementary', { name: 'Details' });
    expect(await within(pane).findByText('1 of 6 tasks · 17%')).toBeInTheDocument();
    expect(within(pane).queryByRole('button', { name: 'Add task' })).toBeNull();
    expect(within(pane).queryByRole('button', { name: 'Edit milestone' })).toBeNull();
  });

  it('area grouping collapses the same way', async () => {
    mockFetch({ '/api/projects/ship': tree, '/api/settings': settings });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const loc = memoryLocation({ path: '/p/ship/timeline', record: true });
    render(
      <QueryClientProvider client={qc}>
        <Router hook={loc.hook} searchHook={loc.searchHook}>
          <TimelineTab slug="ship" groupBy="area" />
        </Router>
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Collapse Backend' }));
    expect(document.querySelector(`[data-bar="${tasks.spec.id}"]`)).toBeNull();
    expect(document.querySelector('[data-group-line="a-be"]')).not.toBeNull();
    expect(document.querySelector(`[data-link="group:a-be>${tasks.review.id}"]`)).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Backend' }));
    expect(last(loc.history)).toBe('/p/ship/timeline?area=a-be');
  });
});
