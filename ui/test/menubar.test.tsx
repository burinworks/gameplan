import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MenuBar } from '../src/screens/menubar/MenuBar';
import { noticeHub } from '../src/api/live';
import { useNotices } from '../src/shell/useNotices';
import { useDockBadge } from '../src/shell/useDockBadge';
import { homeFixture } from './fixtures/home';
import { settingsFixture } from './fixtures/settings';
import { mockFetch } from './setup';

const native = vi.hoisted(() => ({
  openMain: vi.fn(async () => undefined),
  hidePopover: vi.fn(async () => undefined),
  quit: vi.fn(async () => undefined),
  fitPopover: vi.fn(async () => undefined),
  setLoginItem: vi.fn(async () => undefined),
  setMenuBarIcon: vi.fn(async () => undefined),
  setDockBadge: vi.fn(async () => undefined),
  setAppIcon: vi.fn(async () => undefined),
  setWindowOpacity: vi.fn(async (_o: number, _a?: string) => undefined),
  notify: vi.fn(async (_n: unknown) => undefined),
}));
const shellEvents = vi.hoisted(() => new Map<string, () => void>());
vi.mock('../src/shell/native', () => ({
  native,
  isTauri: () => false,
  onNavigate: () => () => {},
  onShellEvent: (name: string, cb: () => void) => {
    shellEvents.set(name, cb);
    return () => shellEvents.delete(name);
  },
}));

type HomeOver = Partial<typeof homeFixture>;

function setup(over: HomeOver = {}, capture: 'ok' | 'network' = 'ok', extra: Record<string, unknown> = {}) {
  const posts: unknown[] = [];
  const f = mockFetch({
    '/api/settings': settingsFixture,
    '/api/badge': { inbox: 0, overdue: 0, review: 0 },
    ...extra,
    '/api/home': () => ({ ...homeFixture, ...over }),
    'POST /api/inbox': ({ body }: { body: unknown }) => {
      if (capture === 'network') throw new TypeError('Failed to fetch');
      posts.push(body);
      return { id: 'i1', text: (body as { text: string }).text };
    },
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MenuBar />
    </QueryClientProvider>,
  );
  return { f, posts, field: screen.getByPlaceholderText('Capture to Inbox…') };
}

describe('MenuBar popover', () => {
  beforeEach(() => Object.values(native).forEach((m) => m.mockClear()));

  it('Enter captures to the inbox, clears the field, keeps focus', async () => {
    const { posts, field } = setup();
    expect(field).toHaveFocus();
    await userEvent.type(field, 'Call the bank{Enter}');
    await waitFor(() => expect(posts).toEqual([{ text: 'Call the bank' }]));
    await waitFor(() => expect(field).toHaveValue(''));
    expect(field).toHaveFocus();
    expect(native.hidePopover).not.toHaveBeenCalled();
  });

  it('the Add button appears once there is text and captures like Enter', async () => {
    const { posts, field } = setup();
    expect(screen.queryByRole('button', { name: /Add/ })).toBeNull();
    await userEvent.type(field, 'Buy stamps');
    await userEvent.click(screen.getByRole('button', { name: /Add/ }));
    await waitFor(() => expect(posts).toEqual([{ text: 'Buy stamps' }]));
    await waitFor(() => expect(field).toHaveValue(''));
    expect(field).toHaveFocus();
  });

  it('blank text sends nothing', async () => {
    const { posts, field } = setup();
    await userEvent.type(field, '   {Enter}');
    expect(posts).toEqual([]);
  });

  it('network error keeps the text and shows the error under the field', async () => {
    const { field } = setup({}, 'network');
    await userEvent.type(field, 'Idea{Enter}');
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(field).toHaveValue('Idea');
  });

  it('shows at most 3 plan rows; clicking one opens the task in the main window', async () => {
    const extra = { n: 4, task: { ...homeFixture.plan[0]!.task, id: 't9', title: 'Fourth thing' }, when: null, resume: null };
    setup({ plan: [...homeFixture.plan, extra] });
    expect(await screen.findByText('Write the spec')).toBeInTheDocument();
    expect(screen.queryByText('Fourth thing')).toBeNull();
    expect(screen.getByText('after standup')).toBeInTheDocument();
    await userEvent.click(screen.getByText('Write the spec'));
    expect(native.openMain).toHaveBeenCalledWith('/p/gameplan/timeline?task=t1');
    expect(native.hidePopover).toHaveBeenCalled();
  });

  it('an empty plan shows one muted row', async () => {
    setup({ plan: [] });
    expect(await screen.findByText('No plan for today')).toBeInTheDocument();
  });

  it('Needs review count hidden at 0, shown at 2; the row opens Home', async () => {
    setup();
    const row = await screen.findByRole('button', { name: /Needs review/ });
    await waitFor(() => expect(row).toHaveTextContent('2'));
    await userEvent.click(row);
    expect(native.openMain).toHaveBeenCalledWith('/');
  });

  it('Needs review shows no count at 0', async () => {
    setup({ needsReview: [] });
    await screen.findByText('Write the spec');
    const row = screen.getByRole('button', { name: 'Needs review' });
    expect(row.querySelector('.gp-mb__count')).toBeNull();
  });

  it('Open Gameplan, Settings… and Quit', async () => {
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Open Gameplan' }));
    expect(native.openMain).toHaveBeenLastCalledWith(undefined);
    await userEvent.click(screen.getByRole('button', { name: 'Settings…' }));
    expect(native.openMain).toHaveBeenLastCalledWith('/settings');
    await userEvent.click(screen.getByRole('button', { name: 'Quit' }));
    expect(native.quit).toHaveBeenCalled();
  });

  it('Esc hides the popover', async () => {
    const { field } = setup();
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(native.hidePopover).toHaveBeenCalled();
  });

  it('↓ from the field moves through the rows, ↑ comes back', async () => {
    const { field } = setup();
    await screen.findByText('Write the spec');
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    expect(screen.getByText('Write the spec').closest('button')).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(screen.getByText('Review wire format').closest('button')).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(field).toHaveFocus();
  });
});

describe('Dock badge', () => {
  beforeEach(() => {
    native.setDockBadge.mockClear();
    window.history.replaceState(null, '', '/menubar');
  });
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('popover posts the chosen badge count', async () => {
    setup({}, 'ok', { '/api/settings': { ...settingsFixture, dock_badge: 'overdue' }, '/api/badge': { inbox: 2, overdue: 3, review: 1 } });
    await waitFor(() => expect(native.setDockBadge).toHaveBeenLastCalledWith(3));
  });

  it('dock_badge none clears the badge', async () => {
    setup({}, 'ok', { '/api/settings': { ...settingsFixture, dock_badge: 'none' }, '/api/badge': { inbox: 2, overdue: 3, review: 1 } });
    await waitFor(() => expect(native.setDockBadge).toHaveBeenLastCalledWith(null));
  });

  it('the main window posts too, so a change made in Settings shows at once', async () => {
    window.history.replaceState(null, '', '/inbox');
    mockFetch({ '/api/settings': { ...settingsFixture, dock_badge: 'none' }, '/api/badge': { inbox: 2, overdue: 0, review: 0 } });
    function Probe() {
      useDockBadge();
      return null;
    }
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <Probe />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(native.setDockBadge).toHaveBeenLastCalledWith(null));
  });
});

describe('Quick add shortcut', () => {
  it('gp://capture focuses the capture field', async () => {
    const { field } = setup();
    field.blur();
    expect(field).not.toHaveFocus();
    act(() => shellEvents.get('gp://capture')?.());
    expect(field).toHaveFocus();
  });
});

describe('Notices', () => {
  const n = { key: 'digest:2026-12-10', title: 'Today', body: '2 due · 1 slipped', path: '/' };
  beforeEach(() => native.notify.mockClear());
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('popover posts notice events; main window ignores them', async () => {
    window.history.replaceState(null, '', '/menubar');
    setup();
    act(() => noticeHub.emit(n));
    expect(native.notify).toHaveBeenCalledWith(n);
  });

  it('main window ignores notice events', () => {
    window.history.replaceState(null, '', '/inbox');
    function Probe() {
      useNotices();
      return null;
    }
    render(<Probe />);
    act(() => noticeHub.emit(n));
    expect(native.notify).not.toHaveBeenCalled();
  });
});

describe('MenuBar theme', () => {
  it('follows the Appearance and accent settings and tells the shell', async () => {
    setup({}, 'ok', { '/api/settings': { ...settingsFixture, appearance: 'dark', accent: '#E5484D' } });
    await waitFor(() => expect(document.documentElement.getAttribute('data-theme')).toBe('dark'));
    expect(document.documentElement.style.getPropertyValue('--gp-accent')).toBe('#E5484D');
    expect(native.setWindowOpacity).toHaveBeenLastCalledWith(expect.any(Number), 'dark');
  });
});
