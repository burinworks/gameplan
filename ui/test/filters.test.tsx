import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Route, Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isTab } from '../src/app/routes';
import { DEFAULT_VIEW, matchesView } from '../src/screens/project/Filters';
import { ProjectScreen } from '../src/screens/project/ProjectScreen';
import { mockFetch } from './setup';
import { projectTree, settings, tasks } from './fixtures/project';

function setup(path = '/p/ship/timeline') {
  mockFetch({ '/api/projects/ship': projectTree, '/api/settings': settings });
  const loc = memoryLocation({ path, record: true });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <Router hook={loc.hook} searchHook={loc.searchHook}>
        <Route path="/p/:slug/:tab?">{(p) => <ProjectScreen slug={p.slug!} tab={isTab(p.tab) ? p.tab : 'timeline'} />}</Route>
      </Router>
    </QueryClientProvider>,
  );
  return loc;
}

const barsShown = () => [...document.querySelectorAll('[data-bar]')].map((e) => e.getAttribute('data-bar'));
const openFilters = async () => {
  fireEvent.click(await screen.findByRole('button', { name: /^Filters/ }));
  return screen.getByRole('dialog', { name: 'Filters' });
};

beforeEach(() => {
  localStorage.clear();
});

describe('matchesView', () => {
  it('empty lists mean all; important only keeps starred tasks', () => {
    expect(matchesView(tasks.spec, DEFAULT_VIEW)).toBe(true);
    expect(matchesView(tasks.spec, { ...DEFAULT_VIEW, priority: ['p1'] })).toBe(false);
    expect(matchesView(tasks.release, { ...DEFAULT_VIEW, priority: ['p1'] })).toBe(true);
    expect(matchesView(tasks.review, { ...DEFAULT_VIEW, executor: ['ai', 'together'] })).toBe(true);
    expect(matchesView(tasks.spec, { ...DEFAULT_VIEW, importantOnly: true })).toBe(false);
    expect(matchesView(tasks.release, { ...DEFAULT_VIEW, importantOnly: true })).toBe(true);
  });
});

describe('Filters popover', () => {
  it('sits before Today in the header, and Group by is no longer in the header', async () => {
    setup();
    const filters = await screen.findByRole('button', { name: 'Filters' });
    const today = screen.getByRole('button', { name: 'Today' });
    expect(filters.compareDocumentPosition(today) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Group by/ })).toBeNull();
  });

  it('a P1 filter hides P2 and P3 rows in Timeline and List and the button counts it', async () => {
    setup();
    await waitFor(() => expect(barsShown()).toContain(tasks.spec.id));
    const pop = await openFilters();
    fireEvent.click(within(pop).getByRole('button', { name: 'P1' }));
    expect(within(pop).getByRole('button', { name: 'P1' })).toHaveAttribute('aria-pressed', 'true');
    expect(barsShown()).toEqual([tasks.release.id]);
    expect(screen.getByRole('button', { name: 'Filters 1' })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('gameplan.view.ship')!).priority).toEqual(['p1']);
    fireEvent.keyDown(pop, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Filters' })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'List' }));
    const table = await screen.findByRole('table', { name: 'Tasks' });
    expect([...table.querySelectorAll('.pl-title')].map((e) => e.textContent)).toEqual(['Signed npm release']);
  });

  it('filters that hide every task keep the groups and offer Reset instead of the empty state', async () => {
    localStorage.setItem('gameplan.view.ship', JSON.stringify({ ...DEFAULT_VIEW, priority: ['p1'], executor: ['together'] }));
    setup();
    await waitFor(() => expect(document.querySelector('[data-group="m1"]')).not.toBeNull());
    expect(barsShown()).toEqual([]);
    expect(screen.queryByText('No tasks yet')).toBeNull();
    expect(screen.getByText('No tasks match the filters')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    await waitFor(() => expect(barsShown()).toContain(tasks.spec.id));
    expect(screen.queryByText('No tasks match the filters')).toBeNull();
    expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument();
  });

  it('drops links that touch a hidden task', async () => {
    setup();
    await waitFor(() => expect(document.querySelector(`[data-link="${tasks.spec.id}>${tasks.review.id}"]`)).not.toBeNull());
    const pop = await openFilters();
    fireEvent.click(within(pop).getByRole('button', { name: 'AI' }));
    expect(barsShown()).toEqual([tasks.review.id]);
    expect(document.querySelector('[data-link]')).toBeNull();
  });

  it('Group by Area regroups the timeline', async () => {
    setup();
    await waitFor(() => expect(barsShown()).toContain(tasks.spec.id));
    const pop = await openFilters();
    fireEvent.click(within(pop).getByRole('radio', { name: 'Area' }));
    expect(await screen.findByRole('button', { name: 'Backend' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'No area' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument();
  });

  it('Show on bars: Priority puts a P1 chip on the bar', async () => {
    setup();
    await waitFor(() => expect(barsShown()).toContain(tasks.release.id));
    expect(document.querySelector('[data-badge-priority]')).toBeNull();
    const pop = await openFilters();
    fireEvent.click(within(pop).getByRole('switch', { name: 'Show priority' }));
    const host = document.querySelector(`[data-bar-badges="${tasks.release.id}"]`) as HTMLElement;
    expect(host.querySelector('[data-badge-priority]')?.textContent).toBe('P1');
    // important is on by default: the release task is starred
    expect(host.querySelector('[data-badge-important]')).not.toBeNull();
  });

  it('Reset clears the filters and the count; the popover shows no task count', async () => {
    setup();
    await waitFor(() => expect(barsShown()).toContain(tasks.spec.id));
    const pop = await openFilters();
    fireEvent.click(within(pop).getByRole('button', { name: 'P2' }));
    fireEvent.click(within(pop).getByRole('switch', { name: 'Important only' }));
    expect(screen.getByRole('button', { name: 'Filters 2' })).toBeInTheDocument();
    expect(pop.textContent).not.toMatch(/\bof\b/);
    fireEvent.click(within(pop).getByRole('button', { name: 'Reset' }));
    expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument();
    expect(barsShown()).toContain(tasks.spec.id);
  });

  it('popover Reset keeps Group by and Show on bars, like Reset filters', async () => {
    localStorage.setItem('gameplan.view.ship', JSON.stringify({ ...DEFAULT_VIEW, groupBy: 'area', priority: ['p1'], executor: ['ai'], importantOnly: true, show: { priority: true, executor: true, important: false } }));
    setup();
    const pop = await openFilters();
    fireEvent.click(within(pop).getByRole('button', { name: 'Reset' }));
    expect(JSON.parse(localStorage.getItem('gameplan.view.ship')!)).toEqual({ ...DEFAULT_VIEW, groupBy: 'area', show: { priority: true, executor: true, important: false } });
  });

  it('Reset filters keeps Group by and Show on bars', async () => {
    localStorage.setItem('gameplan.view.ship', JSON.stringify({ ...DEFAULT_VIEW, groupBy: 'area', priority: ['p1'], executor: ['together'], show: { priority: true, executor: true, important: false } }));
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Reset filters' }));
    await waitFor(() => expect(JSON.parse(localStorage.getItem('gameplan.view.ship')!).priority).toEqual([]));
    expect(JSON.parse(localStorage.getItem('gameplan.view.ship')!)).toEqual({ ...DEFAULT_VIEW, groupBy: 'area', show: { priority: true, executor: true, important: false } });
  });

  it('the List tab says no tasks match and offers Reset filters', async () => {
    localStorage.setItem('gameplan.view.ship', JSON.stringify({ ...DEFAULT_VIEW, priority: ['p1'], executor: ['together'] }));
    setup('/p/ship/list');
    expect(await screen.findByText('No tasks match the filters')).toBeInTheDocument();
    expect(screen.queryByText('No tasks yet')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    await waitFor(() => expect(screen.queryByText('No tasks match the filters')).toBeNull());
    expect(await screen.findByText('Signed npm release')).toBeInTheDocument();
  });

  it('works with defaults when storage is unavailable', async () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      setup();
      await waitFor(() => expect(barsShown()).toContain(tasks.spec.id));
      const pop = await openFilters();
      fireEvent.click(within(pop).getByRole('button', { name: 'P1' }));
      expect(barsShown()).toEqual([tasks.release.id]);
    } finally {
      get.mockRestore();
      set.mockRestore();
    }
  });
});
