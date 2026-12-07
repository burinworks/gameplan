import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { describe, expect, it, vi } from 'vitest';
import type { EventRow } from '../src/api/types';
import { undoStack } from '../src/api/live';
import { Inbox } from '../src/screens/inbox/Inbox';
import { Toaster } from '../src/ui/Toaster';
import { inboxItems, inboxPayload, multiItem, projects, taskHits } from './fixtures/inbox';
import { mockFetch } from './setup';

function setup(routes: Parameters<typeof mockFetch>[0] = {}, items = inboxItems) {
  let live = [...items];
  const triaged = (id: string) => () => {
    live = live.filter((i) => i.id !== id);
    return { item: { id } };
  };
  const fetchFn = mockFetch({
    '/api/inbox': () => inboxPayload(live),
    '/api/projects': projects,
    '/api/search': taskHits,
    'POST /api/inbox/i1/triage': triaged('i1'),
    'POST /api/inbox/i2/triage': triaged('i2'),
    'POST /api/inbox/i4/triage': triaged('i4'),
    'POST /api/events/ev-i1/revert': { ok: true },
    'POST /api/events/ev-cap/revert': { ok: true },
    ...routes,
  });
  const loc = memoryLocation({ path: '/inbox', record: true });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <Router hook={loc.hook}>
        <Inbox />
        <Toaster />
      </Router>
    </QueryClientProvider>,
  );
  return { fetchFn, loc, qc };
}

const ev = (id: string, entityId: string, kind: string, batchId: string): EventRow =>
  ({ id, entityId, kind, batchId, actor: 'you', entity: 'inbox_item', at: new Date().toISOString() }) as unknown as EventRow;
const reverts = (fn: ReturnType<typeof mockFetch>) => fn.mock.calls.map(([u]) => String(u)).filter((u) => u.endsWith('/revert'));

const posts = (fn: ReturnType<typeof mockFetch>) =>
  fn.mock.calls
    .filter(([, i]) => (i as RequestInit | undefined)?.method === 'POST')
    .map(([u, i]) => [String(u), JSON.parse(String((i as RequestInit).body))]);

describe('Inbox', () => {
  it('lists items with actor and age', async () => {
    setup();
    expect(await screen.findAllByRole('listitem')).toHaveLength(4);
    expect(screen.getAllByText(/^You · (today|yesterday) \d\d:\d\d$/).length).toBeGreaterThan(0);
    expect(screen.getByText(/^claude-code · (today|yesterday) \d\d:\d\d$/)).toBeInTheDocument();
    expect(screen.getByText(/^You · \d\d\/\d\d\/\d{4} \d\d:\d\d$/)).toBeInTheDocument();
    expect(screen.getByText('اشتري الحليب')).toHaveAttribute('dir', 'auto');
  });

  it('shows the empty state with a CTA that focuses the capture field', async () => {
    setup({}, []);
    expect(await screen.findByText('Inbox is empty')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Capture something' }));
    expect(screen.getByRole('textbox', { name: 'Capture' })).toHaveFocus();
  });

  it('shows the count in the header and both hints, Add enabled once there is text', async () => {
    setup();
    await screen.findAllByRole('listitem');
    expect(screen.getByRole('heading', { name: /Inbox/ })).toHaveTextContent('4');
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
    expect(screen.getByText('New line')).toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox', { name: 'Capture' }), 'x');
    expect(screen.getByRole('button', { name: 'Add' })).toBeEnabled();
  });

  it('dismisses with an undo line', async () => {
    const { fetchFn } = setup();
    const row = (await screen.findByText('Call the landlord about the lease')).closest('li')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(posts(fetchFn)).toContainEqual(['/api/inbox/i1/triage', { as: 'dismiss' }]));
    expect(await screen.findByRole('button', { name: 'Undo' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Call the landlord about the lease')).not.toBeInTheDocument());
  });

  it('a dismissed row fades and collapses, then goes', async () => {
    setup();
    const row = (await screen.findByText('Call the landlord about the lease')).closest('li')!;
    expect(row).toHaveAttribute('data-state', 'open');
    await userEvent.click(within(row).getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'closing'));
    expect(row).toHaveAttribute('inert');
    await waitFor(() => expect(row).not.toBeInTheDocument());
  });

  it('d dismisses with the same row exit, and arrows skip the leaving row', async () => {
    setup();
    await screen.findAllByRole('listitem');
    await userEvent.keyboard('{ArrowDown}d');
    const row = screen.getByText('Call the landlord about the lease').closest('li')!;
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'closing'));
    await userEvent.keyboard('{ArrowDown}');
    expect(row).not.toHaveAttribute('aria-current');
  });

  it('a captured item eases in; rows there on load do not', async () => {
    let items = [...inboxItems];
    const added = { id: 'i9', text: 'Buy stamps', title: 'Buy stamps', lines: 1, by: 'you', at: new Date().toISOString() };
    setup({ '/api/inbox': () => inboxPayload(items), 'POST /api/inbox': () => ((items = [added, ...items]), added) });
    const rows = await screen.findAllByRole('listitem');
    for (const r of rows) expect(r).toHaveAttribute('data-state', 'open');
    await userEvent.type(screen.getByRole('textbox', { name: 'Capture' }), 'Buy stamps{Enter}');
    const fresh = (await screen.findByText('Buy stamps')).closest('li')!;
    expect(fresh).toHaveAttribute('data-state', 'new');
  });

  it('adds as a to-do to a searched task', async () => {
    const { fetchFn } = setup();
    const row = (await screen.findByText('Draft release notes')).closest('li')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Add as to-do' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Find a task' }), 'wire');
    await userEvent.click(await screen.findByRole('menuitem', { name: /Wire the sync client/ }));
    await waitFor(() => expect(posts(fetchFn)).toContainEqual(['/api/inbox/i4/triage', { as: 'todo', taskId: 't1' }]));
  });

  it('makes a task by navigating to the new-task pane', async () => {
    const { loc } = setup();
    const row = (await screen.findByText('Draft release notes')).closest('li')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Make task' }));
    expect(await screen.findByText('MCP pipe')).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Beta' }));
    const url = loc.history!.at(-1)!;
    expect(url).toMatch(/^\/p\/gameplan\/timeline\?/);
    expect(url).toContain('new=task');
    expect(url).toContain('milestone=g2');
    expect(url).toContain('inbox=i4');
    expect(url).toContain('title=Draft+release+notes');
  });

  it('Esc closes Make task when its milestones load after it opens', async () => {
    setup();
    const user = userEvent.setup();
    const row = (await screen.findByText('Draft release notes')).closest('li')!;
    await user.click(within(row).getByRole('button', { name: 'Make task' }));
    expect(await screen.findByRole('menuitem', { name: 'Beta' })).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toHaveAttribute('role', 'menuitem'));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('Esc closes Make task while its milestones are still loading', async () => {
    setup({ '/api/projects': () => new Promise(() => {}) });
    const user = userEvent.setup();
    const row = (await screen.findByText('Draft release notes')).closest('li')!;
    await user.click(within(row).getByRole('button', { name: 'Make task' }));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('keeps the row and shows the conflict line on a 409', async () => {
    setup({ 'POST /api/inbox/i1/triage': () => Response.json({ error: { code: 'conflict', message: 'already triaged' } }, { status: 409 }) });
    const row = (await screen.findByText('Call the landlord about the lease')).closest('li')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Dismiss' }));
    expect(await screen.findByText('Changed since — reload to see the latest')).toBeInTheDocument();
    expect(screen.getByText('Call the landlord about the lease')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });

  it('captures text with Enter', async () => {
    const { fetchFn } = setup({ 'POST /api/inbox': { id: 'i9', text: 'Buy stamps', by: 'you', at: new Date().toISOString() } });
    await screen.findAllByRole('listitem');
    await userEvent.type(screen.getByRole('textbox', { name: 'Capture' }), 'Buy stamps{Enter}');
    await waitFor(() => expect(posts(fetchFn)).toContainEqual(['/api/inbox', { text: 'Buy stamps' }]));
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Capture' })).toHaveValue(''));
  });

  it('moves with arrow keys and dismisses with d', async () => {
    const { fetchFn } = setup();
    await screen.findAllByRole('listitem');
    await userEvent.keyboard('{ArrowDown}{ArrowDown}d');
    await waitFor(() => expect(posts(fetchFn)).toContainEqual(['/api/inbox/i2/triage', { as: 'dismiss' }]));
  });

  it('undo reverts its own triage event, not a later capture', async () => {
    const { fetchFn } = setup();
    const row = (await screen.findByText('Call the landlord about the lease')).closest('li')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Dismiss' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    undoStack.push(ev('ev-i1', 'i1', 'triaged', 'b1'));
    undoStack.push(ev('ev-cap', 'i9', 'created', 'b2'));
    await waitFor(() => expect(reverts(fetchFn)).toEqual(['/api/events/ev-i1/revert']));
    expect(await screen.findByText('Call the landlord about the lease')).toBeInTheDocument();
  });

  it('undo uses an event that already arrived', async () => {
    const { fetchFn } = setup();
    const row = (await screen.findByText('Call the landlord about the lease')).closest('li')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Dismiss' }));
    undoStack.push(ev('ev-i1', 'i1', 'triaged', 'b1'));
    undoStack.push(ev('ev-cap', 'i9', 'created', 'b2'));
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(reverts(fetchFn)).toEqual(['/api/events/ev-i1/revert']));
  });

  describe('multiline items', () => {
    it('row shows the first line and the line count', async () => {
      setup({}, [multiItem]);
      expect(await screen.findByText('Plan')).toBeInTheDocument();
      expect(screen.getByText('2 more lines')).toBeInTheDocument();
    });

    it('View opens the full text; Esc closes; Space toggles it on the selected row', async () => {
      const user = userEvent.setup();
      setup({}, [multiItem]);
      await screen.findByText('Plan');
      await user.click(screen.getByText('Plan'));
      const peek = screen.getByRole('dialog', { name: 'Inbox item' });
      expect(peek).toHaveAttribute('aria-modal', 'true');
      expect(peek.querySelector('.gp-selectable')!.textContent).toBe('Plan\na\nb');
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).toBeNull();
      act(() => (document.activeElement as HTMLElement | null)?.blur());
      await user.keyboard('{ArrowDown}{ }');
      expect(screen.getByRole('dialog', { name: 'Inbox item' })).toBeInTheDocument();
      await user.keyboard('{ }');
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('peek Close fades out; Esc is instant', async () => {
      const user = userEvent.setup();
      setup({}, [multiItem]);
      await screen.findByText('Plan');
      await user.click(screen.getByText('Plan'));
      await user.click(screen.getByRole('button', { name: 'Close' }));
      expect(document.querySelector('.gp-peek__tint[data-state="closing"]')).not.toBeNull();
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      await user.click(screen.getByText('Plan'));
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('Copy puts the full text on the clipboard', async () => {
      const user = userEvent.setup();
      const writeText = vi.fn(() => Promise.resolve());
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
      setup({}, [multiItem]);
      await screen.findByText('Plan');
      await user.click(screen.getByText('Plan'));
      await user.click(screen.getByRole('button', { name: 'Copy' }));
      expect(writeText).toHaveBeenCalledWith('Plan\na\nb');
      expect(await screen.findByText('Copied')).toBeInTheDocument();
      const copy = screen.getByRole('button', { name: 'Copy' });
      expect(copy).toHaveAttribute('data-copied');
      await waitFor(() => expect(copy).not.toHaveAttribute('data-copied'), { timeout: 2000 });
    });

    it('peek closes when the item disappears', async () => {
      const user = userEvent.setup();
      let items = [multiItem];
      const { qc: client } = setup({ '/api/inbox': () => inboxPayload(items) }, [multiItem]);
      await screen.findByText('Plan');
      await user.click(screen.getByText('Plan'));
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      items = [];
      await act(() => client.invalidateQueries({ queryKey: ['inbox'] }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('to-do button reads Add as to-dos for multiline, hidden over 20 lines', async () => {
      setup({}, [multiItem, { ...multiItem, id: 'm2', lines: 21 }]);
      await screen.findAllByText('Plan');
      expect(screen.getAllByRole('button', { name: 'Add as to-dos' })).toHaveLength(1);
    });

    it('the peek has Make task and Add as to-dos; Make task from the peek opens the milestone menu', async () => {
      const user = userEvent.setup();
      const { loc } = setup({}, [multiItem]);
      await screen.findByText('Plan');
      await user.click(screen.getByText('Plan'));
      const peek = screen.getByRole('dialog', { name: 'Inbox item' });
      expect(within(peek).getByRole('button', { name: 'Add as to-dos' })).toBeInTheDocument();
      expect(within(peek).getByRole('button', { name: 'Make task' })).toHaveClass('gp-btn--primary');
      await user.click(within(peek).getByRole('button', { name: 'Make task' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Alpha' }));
      expect(loc.history!.at(-1)).toContain('inbox=m1');
    });

    it('there is no View button; Dismiss is a trash icon', async () => {
      setup({}, [multiItem]);
      await screen.findByText('Plan');
      expect(screen.queryByRole('button', { name: 'View' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Dismiss' }).querySelector('path')).toHaveAttribute('d', expect.stringContaining('M4 7h16'));
    });

    it('each action sits in its own list column', async () => {
      setup({}, [multiItem, inboxItems[0]!]);
      await screen.findByText('Plan');
      for (const b of screen.getAllByRole('button', { name: 'Make task' })) expect(b).toHaveClass('gp-inbox__make');
      for (const b of screen.getAllByRole('button', { name: /^Add as to-do/ })) expect(b).toHaveClass('gp-inbox__todo');
      for (const b of screen.getAllByRole('button', { name: 'Dismiss' })) expect(b).toHaveClass('gp-inbox__dismiss');
    });

    it('one extra line is singular', async () => {
      setup({}, [{ ...multiItem, text: 'Plan\na', lines: 2 }]);
      expect(await screen.findByText('1 more line')).toBeInTheDocument();
    });

    it('RTL first line keeps dir=auto', async () => {
      setup({}, [{ ...multiItem, text: 'שלום\nhello', title: 'שלום', lines: 2 }]);
      expect(await screen.findByText('שלום')).toHaveAttribute('dir', 'auto');
    });

    it('Make task on a multiline item puts only the inbox id in the URL', async () => {
      const user = userEvent.setup();
      const { loc } = setup({}, [multiItem]);
      await screen.findByText('Plan');
      await user.click(screen.getByRole('button', { name: 'Make task' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Alpha' }));
      const url = loc.history!.at(-1)!;
      expect(url).toContain('inbox=m1');
      expect(url).not.toContain('title=');
    });
  });
});
