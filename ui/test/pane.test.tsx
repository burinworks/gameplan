import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { Router, useSearch } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { today } from '../src/app/today';
import { addDays } from '../src/pane/dates';
import { htmlToMd, mdToHtml } from '../src/pane/markdown';
import { NewMilestone } from '../src/pane/NewMilestone';
import { NewTask } from '../src/pane/NewTask';
import { Pane } from '../src/pane/Pane';
import { MOTION, skipNextExit } from '../src/ui/motion';
import { TaskPane } from '../src/pane/TaskPane';
import { readFileSync } from 'node:fs';
import paneCss from '../src/pane/task-pane.css?raw';
import { Toaster } from '../src/ui/Toaster';
import { settingsFixture } from './fixtures/settings';
import { mockFetch } from './setup';
import { projectTree, taskDetail, todo, treeTask } from './fixtures/pane';

function Probe() {
  return <output data-testid="search">{useSearch()}</output>;
}

function mount(ui: ReactNode, routes: Record<string, unknown>) {
  const fetchMock = mockFetch(routes as never);
  const { hook, searchHook } = memoryLocation({ path: '/p/acme/timeline', searchPath: '' });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <Router hook={hook} searchHook={searchHook}>
        {ui}
        <Probe />
        <Toaster />
      </Router>
    </QueryClientProvider>,
  );
  return { fetchMock, qc };
}

const bodies = (f: ReturnType<typeof mockFetch>, method: string, path: string) =>
  f.mock.calls
    .filter(([url, init]) => new URL(String(url), 'http://x').pathname === path && (init?.method ?? 'GET') === method)
    .map(([, init]) => (init?.body ? JSON.parse(String(init.body)) : undefined));

const taskRoutes = (over: Parameters<typeof taskDetail>[0] = {}) => ({
  '/api/tasks/t1': taskDetail(over),
  '/api/projects/acme': projectTree(),
  'POST /api/tasks/t1/review': {},
  'PUT /api/tasks/t1/resume': {},
  'PATCH /api/tasks/t1': {},
  'PATCH /api/todos/d1': {},
  'POST /api/tasks/t1/reschedule': {},
  'POST /api/archive': { ok: true },
  'POST /api/restore': { ok: true },
});

const afterLast = (due: string) => {
  const next = '2026-12-01' >= today() ? '2026-12-02' : today();
  return next < due ? next : addDays(due, -1);
};

describe('Pane motion', () => {
  function mountPane() {
    mockFetch({ ...taskRoutes(), '/api/tasks/t2': taskDetail({ id: 't2', title: 'Second' }) } as never);
    const loc = memoryLocation({ path: '/p/acme/timeline', searchPath: 'task=t1' });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <Router hook={loc.hook} searchHook={loc.searchHook}>
          <Pane slug="acme" />
        </Router>
      </QueryClientProvider>,
    );
    return loc;
  }

  it('leaves on close with the last task still shown', async () => {
    mountPane();
    await screen.findByRole('button', { name: 'Edit task' });
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]!);
    const aside = screen.getByRole('complementary', { name: 'Details' });
    expect(aside).toHaveAttribute('data-state', 'closing');
    expect(within(aside).getByRole('button', { name: 'Edit task' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Details' })).toBeNull(), { timeout: MOTION.d2 * 4 });
  });

  it('Esc-driven close is instant', async () => {
    const loc = mountPane();
    await screen.findByRole('button', { name: 'Edit task' });
    act(() => {
      skipNextExit();
      loc.navigate('/p/acme/timeline');
    });
    expect(screen.queryByRole('complementary', { name: 'Details' })).toBeNull();
  });

  it('switching tasks keeps the same pane node', async () => {
    const loc = mountPane();
    await screen.findByRole('button', { name: 'Edit task' });
    const before = screen.getByRole('complementary', { name: 'Details' });
    act(() => loc.navigate('/p/acme/timeline?task=t2'));
    expect(screen.getByRole('complementary', { name: 'Details' })).toBe(before);
  });
});

describe('TaskPane', () => {
  const edit = async () => fireEvent.click(await screen.findByRole('button', { name: 'Edit task' }));

  it('review task: Accept posts accept', async () => {
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes({ status: 'review' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/tasks/t1/review')).toEqual([{ decision: 'accept' }]));
  });

  it('review task: Send back with a note', async () => {
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes({ status: 'review' }));
    expect(await screen.findByText(/finished this/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Send back' }));
    const note = screen.getByPlaceholderText('What needs fixing…');
    fireEvent.change(note, { target: { value: 'tests fail' } });
    fireEvent.keyDown(note, { key: 'Enter' });
    await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/tasks/t1/review')).toEqual([{ decision: 'send_back', note: 'tests fail' }]));
  });

  it('review bar names the actor of the event that set review, never Agent for you', async () => {
    const events = [{ id: 'e1', kind: 'created', actor: 'you', entity: 'task', entityId: 't1', after: { status: 'review' }, before: null, at: '2026-11-26T09:00:00.000Z' }];
    mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes({ status: 'review', events: events as never }));
    const bar = await screen.findByRole('region', { name: 'Review' });
    expect(bar).toHaveTextContent('You');
    expect(bar).not.toHaveTextContent('Agent');
  });

  it('non-review task has no review bar', async () => {
    mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes());
    await screen.findByRole('button', { name: 'Edit task' });
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
  });

  const logEntry = (id: string, text: string, by = 'you') => ({ id, text, by, at: '2026-11-27T10:00:00.000Z', editedAt: null });
  const openLog = async () => fireEvent.click(await screen.findByRole('tab', { name: /Execution log/ }));

  it('execution log: Enter adds an entry, Shift+Enter does not', async () => {
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, { ...taskRoutes(), 'POST /api/tasks/t1/log': logEntry('l9', 'x') });
    await openLog();
    const input = screen.getByRole('textbox', { name: 'Add to the execution log' });
    expect(input).toHaveAttribute('placeholder', 'Where did you stop?');
    fireEvent.change(input, { target: { value: 'Stopped at the dry run' } });
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
    expect(bodies(fetchMock, 'POST', '/api/tasks/t1/log')).toEqual([]);
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/tasks/t1/log')).toEqual([{ text: 'Stopped at the dry run' }]));
    expect(input).toHaveValue('');
  });

  it('execution log: entries newest first with actor, tab shows the count', async () => {
    mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes({ log: [logEntry('l2', 'Second', 'ai:Codex'), logEntry('l1', 'First')] }));
    expect(await screen.findByRole('tab', { name: /Execution log\s*2/ })).toBeInTheDocument();
    await openLog();
    const items = screen.getAllByRole('listitem').map((li) => li.textContent ?? '');
    expect(items[0]).toContain('Second');
    expect(items[0]).toContain('Codex');
    expect(items[1]).toContain('First');
  });

  it('execution log: Edit from the … menu saves on Enter', async () => {
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, { ...taskRoutes({ log: [logEntry('l1', 'Old text')] }), 'PATCH /api/log/l1': logEntry('l1', 'New text') });
    await openLog();
    fireEvent.click(screen.getByRole('button', { name: 'Entry actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
    const edit = screen.getByRole('textbox', { name: 'Edit entry' });
    fireEvent.change(edit, { target: { value: 'New text' } });
    fireEvent.keyDown(edit, { key: 'Enter' });
    await waitFor(() => expect(bodies(fetchMock, 'PATCH', '/api/log/l1')).toEqual([{ text: 'New text' }]));
  });

  it('execution log: Delete shows Undo; Undo keeps the entry, otherwise it is deleted', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, {
        ...taskRoutes({ log: [logEntry('l1', 'One'), logEntry('l2', 'Two')] }),
        'DELETE /api/log/l1': { ok: true },
        'DELETE /api/log/l2': { ok: true },
      });
      await openLog();
      fireEvent.click(screen.getAllByRole('button', { name: 'Entry actions' })[0]!);
      fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      expect(screen.getByText('One')).toBeInTheDocument();
      fireEvent.click(screen.getAllByRole('button', { name: 'Entry actions' })[1]!);
      fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
      expect(document.querySelector('.gp-toast[data-state="open"]')).toHaveTextContent('Entry deleted');
      expect(bodies(fetchMock, 'DELETE', '/api/log/l2')).toEqual([]);
      act(() => {
        vi.advanceTimersByTime(6100);
      });
      await waitFor(() => expect(bodies(fetchMock, 'DELETE', '/api/log/l2')).toHaveLength(1));
      expect(bodies(fetchMock, 'DELETE', '/api/log/l1')).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('has three tabs; Details is first and shows no Length row', async () => {
    mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes({ todos: [todo({ id: 'd1', done: true }), todo({ id: 'd2' }), todo({ id: 'd3' })] }));
    const tabs = await screen.findAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Details', 'To-dos1/3', 'Execution log']);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByText('Length')).toBeNull();
    expect(screen.queryByText(/Where I left off/)).toBeNull();
  });

  it('review bar sits above the tabs', async () => {
    mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes({ status: 'review' }));
    const bar = await screen.findByRole('region', { name: 'Review' });
    const tablist = screen.getByRole('tablist');
    expect(bar.compareDocumentPosition(tablist) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('the title is a field with a "Task name" placeholder', async () => {
    mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes());
    await edit();
    expect(await screen.findByRole('textbox', { name: 'Title' })).toHaveAttribute('placeholder', 'Task name');
  });

  it('Important is a star toggle without text', async () => {
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes());
    const star = await screen.findByRole('button', { name: 'Important' });
    expect(star).toHaveAttribute('aria-pressed', 'false');
    expect(star.textContent).toBe('');
    fireEvent.click(star);
    await waitFor(() => expect(bodies(fetchMock, 'PATCH', '/api/tasks/t1')).toEqual([{ important: true }]));
  });

  it('ticking a next to-do PATCHes done; a locked to-do is not focusable', async () => {
    const todos = [todo({ id: 'd1', title: 'First', state: 'next' }), todo({ id: 'd2', title: 'Second', state: 'locked', ord: 1 })];
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes({ todos }));
    fireEvent.click(await screen.findByRole('tab', { name: /To-dos/ }));
    fireEvent.click(await screen.findByRole('checkbox', { name: 'First' }));
    await waitFor(() => expect(bodies(fetchMock, 'PATCH', '/api/todos/d1')).toEqual([{ done: true }]));
    expect(screen.getByRole('checkbox', { name: 'Second' })).toHaveAttribute('tabindex', '-1');
    expect(screen.getByText('0 / 2')).toBeInTheDocument();
  });

  it('free-order to-dos: any open to-do can be ticked, whatever its position; only a to-do with an open dependency is locked and sits in a later block', async () => {
    const todos = [
      todo({ id: 'd1', title: 'First', state: 'open' }),
      todo({ id: 'd2', title: 'Second', state: 'open', ord: 1 }),
      todo({ id: 'd3', title: 'Third', state: 'locked', ord: 2, after: ['d1'] }),
    ];
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes({ todos }));
    fireEvent.click(await screen.findByRole('tab', { name: /To-dos/ }));
    const second = await screen.findByRole('checkbox', { name: 'Second' });
    expect(second).not.toHaveAttribute('aria-disabled');
    expect(second).toHaveAttribute('tabindex', '0');
    expect(second.closest('li')).not.toHaveClass('is-locked');
    fireEvent.click(second);
    await waitFor(() => expect(bodies(fetchMock, 'PATCH', '/api/todos/d2')).toEqual([{ done: true }]));
    expect(screen.getByRole('checkbox', { name: 'Third' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByText(/Waits for/)).toBeNull();
    expect(screen.getByText('Third').closest('[data-todo]')).toHaveAttribute('data-block', '1');
    expect(screen.getByText('Second').closest('[data-todo]')).toHaveAttribute('data-block', '0');
  });

  it.each([
    ['To-dos', /To-dos/],
    ['Execution log', /Execution log/],
  ])('the pencil on the %s tab opens the edit form', async (_name, tabName) => {
    mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes());
    fireEvent.click(await screen.findByRole('tab', { name: tabName }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit task' }));
    expect(await screen.findByRole('textbox', { name: 'Title' })).toHaveValue('Draft the spec');
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('E on the To-dos tab opens the edit form; e typed in a field is text; Esc cancels back to the tabs', async () => {
    mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes());
    fireEvent.click(await screen.findByRole('tab', { name: /To-dos/ }));
    fireEvent.keyDown(document.body, { key: 'e' });
    const title = await screen.findByRole('textbox', { name: 'Title' });
    fireEvent.keyDown(title, { key: 'e' });
    expect(screen.getByRole('textbox', { name: 'Title' })).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Title' })).toBeNull());
    expect(screen.getByRole('tablist')).toBeInTheDocument();
  });

  const group = (name: string) => within(screen.getByRole('group', { name }));
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save task' }));

  it('Next day on Start moves the whole task (length kept); Save reschedules without cascade', async () => {
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes());
    await edit();
    fireEvent.click(group('Start').getByRole('button', { name: 'Next day' }));
    expect(bodies(fetchMock, 'POST', '/api/tasks/t1/reschedule')).toEqual([]);
    save();
    await waitFor(() =>
      expect(bodies(fetchMock, 'POST', '/api/tasks/t1/reschedule')).toEqual([{ start: '2026-11-21', end: '2026-11-26', cascade: false }]),
    );
    expect(bodies(fetchMock, 'PATCH', '/api/tasks/t1')).toEqual([]);
  });

  it('Next day on End changes only the end', async () => {
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes());
    await edit();
    fireEvent.click(group('End').getByRole('button', { name: 'Next day' }));
    save();
    await waitFor(() =>
      expect(bodies(fetchMock, 'POST', '/api/tasks/t1/reschedule')).toEqual([{ start: '2026-11-20', end: '2026-11-26', cascade: false }]),
    );
  });

  it('picking a start day in the calendar keeps the length', async () => {
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes());
    await edit();
    fireEvent.click(group('Start').getByRole('button', { name: /Nov 20/ }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Start calendar' })).getByRole('button', { name: /Nov 27/ }));
    save();
    await waitFor(() =>
      expect(bodies(fetchMock, 'POST', '/api/tasks/t1/reschedule')).toEqual([{ start: '2026-11-27', end: '2026-12-02', cascade: false }]),
    );
  });

  it('End cannot go before Start: Previous day is disabled at the start date', async () => {
    mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes({ start: '2026-11-25', end: '2026-11-25' }));
    await edit();
    expect(group('End').getByRole('button', { name: 'Previous day' })).toBeDisabled();
  });

  it('every changed attribute goes in one PATCH on Save, then the pane is back to reading', async () => {
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes());
    await edit();
    const title = screen.getByRole('textbox', { name: 'Title' });
    fireEvent.change(title, { target: { value: 'Draft the spec, v2' } });
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Priority' })).getByRole('radio', { name: 'P1' }));
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Done by' })).getByRole('radio', { name: 'AI' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Area: None' }));
    fireEvent.click(await screen.findByRole('menuitemradio', { name: 'Frontend' }));
    expect(bodies(fetchMock, 'PATCH', '/api/tasks/t1')).toEqual([]);
    save();
    await waitFor(() =>
      expect(bodies(fetchMock, 'PATCH', '/api/tasks/t1')).toEqual([{ title: 'Draft the spec, v2', area: 'Frontend', priority: 'p1', executor: 'ai' }]),
    );
    expect(bodies(fetchMock, 'POST', '/api/tasks/t1/reschedule')).toEqual([]);
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Title' })).toBeNull());
    expect(screen.getByRole('tablist')).toBeInTheDocument();
  });

  it('Save task is disabled until something changes; Enter in the title saves', async () => {
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes());
    await edit();
    expect(screen.getByRole('button', { name: 'Save task' })).toBeDisabled();
    const title = screen.getByRole('textbox', { name: 'Title' });
    fireEvent.keyDown(title, { key: 'Enter' });
    expect(bodies(fetchMock, 'PATCH', '/api/tasks/t1')).toEqual([]);
    fireEvent.change(title, { target: { value: 'Renamed' } });
    expect(screen.getByRole('button', { name: 'Save task' })).toBeEnabled();
    fireEvent.keyDown(title, { key: 'Enter' });
    await waitFor(() => expect(bodies(fetchMock, 'PATCH', '/api/tasks/t1')).toEqual([{ title: 'Renamed' }]));
  });

  it('Context is part of the form: the description goes in the PATCH on Save', async () => {
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes({ description: 'Hello **world**' }));
    await edit();
    const ctx = await screen.findByRole('textbox', { name: 'Context' });
    expect(ctx.innerHTML).toContain('<strong>world</strong>');
    ctx.textContent = 'Plain note';
    fireEvent.input(ctx);
    save();
    await waitFor(() => expect(bodies(fetchMock, 'PATCH', '/api/tasks/t1')).toEqual([{ description: 'Plain note' }]));
  });

  it('a refused save shows the engine message in the form and keeps it open with the edits', async () => {
    mount(<TaskPane taskId="t1" slug="acme" />, {
      ...taskRoutes(),
      'PATCH /api/tasks/t1': () => Response.json({ error: { code: 'invalid', message: 'title is too long' } }, { status: 400 }),
    });
    await edit();
    const title = screen.getByRole('textbox', { name: 'Title' });
    fireEvent.change(title, { target: { value: 'Rejected' } });
    save();
    expect(await screen.findByRole('alert')).toHaveTextContent('Title is too long');
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Rejected');
    expect(screen.getByRole('button', { name: 'Save task' })).toBeEnabled();
  });

  it('an agent update while the form is open does not change what is being edited', async () => {
    const { qc } = mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes());
    await edit();
    const title = (await screen.findByLabelText('Title')) as HTMLInputElement;
    fireEvent.change(title, { target: { value: 'My edit' } });
    act(() => {
      qc.setQueryData(['task', 't1'], taskDetail({ title: 'Agent rename' }));
    });
    expect(title.value).toBe('My edit');
  });

  it('a field the user did not touch is not sent back over an agent change', async () => {
    const { qc, fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes());
    await edit();
    act(() => {
      qc.setQueryData(['task', 't1'], taskDetail({ title: 'Agent rename' }));
    });
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Priority' })).getByRole('radio', { name: 'P3' }));
    save();
    await waitFor(() => expect(bodies(fetchMock, 'PATCH', '/api/tasks/t1')).toEqual([{ priority: 'p3' }]));
  });

  it('Archive shows Task archived with Undo that restores', async () => {
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes());
    fireEvent.click(await screen.findByRole('button', { name: 'Archive task' }));
    expect(await screen.findByText('Task archived')).toBeInTheDocument();
    expect(bodies(fetchMock, 'POST', '/api/archive')).toEqual([{ entity: 'task', id: 't1' }]);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/restore')).toEqual([{ entity: 'task', id: 't1' }]));
    expect(await screen.findByRole('heading', { name: 'Draft the spec' })).toBeInTheDocument();
  });

  it('shows deliverables: short sha, PR number with state, ticket key', async () => {
    const att = (id: string, kind: string, extra: object) => ({ id, taskId: 't1', role: 'deliverable', kind, title: null, url: `https://github.com/o/r/${id}`, ref: null, state: null, actor: null, at: '', archivedAt: null, ...extra });
    mount(
      <TaskPane taskId="t1" slug="acme" />,
      taskRoutes({ deliverables: [att('c', 'commit', { ref: 'abcdef1234', title: 'Bump version', actor: 'ai:Codex' }), att('p', 'pr', { ref: '#12', state: 'open' }), att('k', 'ticket', { ref: 'ENG-4' })] as never }),
    );
    const list = within(await screen.findByRole('list', { name: 'Deliverables' }));
    const rows = list.getAllByRole('listitem').map((li) => li.textContent);
    expect(rows[0]).toContain('Bump version');
    expect(rows[0]).toContain('abcdef1 · Codex');
    expect(rows[1]).toContain('PR #12 · open');
    expect(rows[2]).toContain('ENG-4');
  });

  it('adds a dependency from the same-project picker on Save', async () => {
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, { ...taskRoutes(), 'POST /api/dependencies': {} });
    await edit();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add dependency' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Add dependency' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Write tests' }));
    expect(screen.getByText('Write tests', { selector: '.gp-tp__dep-title' })).toBeInTheDocument();
    expect(bodies(fetchMock, 'POST', '/api/dependencies')).toEqual([]);
    save();
    await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/dependencies')).toEqual([{ fromTaskId: 't1', taskId: 't2' }]));
  });

  it('Depends on offers other milestones being done (not its own) and removes any chip on Save', async () => {
    const dependsOn = [
      { depId: 'dep1', id: 't2', title: 'Write tests', kind: 'task', bad: false },
      { depId: 'dep2', id: 'm2', title: 'Launch', kind: 'milestone', bad: false },
    ];
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, {
      ...taskRoutes({ dependsOn: dependsOn as never }),
      'DELETE /api/dependencies/dep1': { ok: true },
      'DELETE /api/dependencies/dep2': { ok: true },
    });
    await edit();
    expect(await screen.findByText('Launch done')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Launch done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Write tests' }));
    const deletes = () => fetchMock.mock.calls.filter(([, i]) => i?.method === 'DELETE').map(([u]) => new URL(String(u), 'http://x').pathname);
    expect(deletes()).toEqual([]);
    save();
    await waitFor(() => expect(deletes().sort()).toEqual(['/api/dependencies/dep1', '/api/dependencies/dep2']));
  });

  it('picking "<milestone> done" adds a milestone dependency', async () => {
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, { ...taskRoutes(), 'POST /api/dependencies': {} });
    await edit();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add dependency' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Add dependency' }));
    expect(screen.queryByRole('menuitem', { name: 'Beta done' })).toBeNull();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Launch done' }));
    save();
    await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/dependencies')).toEqual([{ fromTaskId: 't1', milestoneId: 'm2' }]));
  });

  it('the edit form has no Blocks, Deliverables, tabs or status chip; reading shows Blocks', async () => {
    const blocks = [{ depId: 'dep7', id: 't2', title: 'Write tests', kind: 'task', bad: false }];
    mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes({ blocks: blocks as never }));
    expect(await screen.findByText('Blocks')).toBeInTheDocument();
    await edit();
    expect(screen.queryByText('Blocks')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Deliverables' })).toBeNull();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Important' })).toBeNull();
    expect(screen.queryByText('Doing')).toBeNull();
  });

  it('Depends on is hidden when there is nothing to depend on', async () => {
    const tree = projectTree();
    tree.milestones = [{ ...tree.milestones[0]!, tasks: [treeTask()] }];
    mount(<TaskPane taskId="t1" slug="acme" />, { ...taskRoutes(), '/api/projects/acme': tree });
    await edit();
    await screen.findByRole('button', { name: /^Milestone: Beta/ });
    expect(screen.queryByText('Depends on')).toBeNull();
  });

  it('Milestone select: "Add new…" creates the milestone and selects it; Save moves the task', async () => {
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, { ...taskRoutes(), 'POST /api/projects/acme/milestones': { id: 'm9', name: 'Docs' } });
    await edit();
    fireEvent.click(await screen.findByRole('button', { name: 'Milestone: Beta' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add new…' }));
    const pop = within(screen.getByRole('dialog', { name: 'New milestone' }));
    fireEvent.change(pop.getByRole('textbox', { name: 'Milestone name' }), { target: { value: 'Docs' } });
    fireEvent.click(pop.getByRole('button', { name: 'Create milestone' }));
    await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/projects/acme/milestones')).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'New milestone' })).toBeNull());
    save();
    await waitFor(() => expect(bodies(fetchMock, 'PATCH', '/api/tasks/t1')).toEqual([{ milestoneId: 'm9' }]));
  });

  it('Area select: "Add new…" adds the area to the project; Save sets it', async () => {
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, { ...taskRoutes(), 'PATCH /api/projects/acme': {} });
    await edit();
    await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => String(u).endsWith('/api/projects/acme'))).toBe(true));
    fireEvent.click(await screen.findByRole('button', { name: 'Area: None' }));
    await screen.findByRole('menuitemradio', { name: 'Frontend' });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add new…' }));
    const input = screen.getByRole('textbox', { name: 'New area' });
    fireEvent.change(input, { target: { value: 'Backend' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(bodies(fetchMock, 'PATCH', '/api/projects/acme')).toEqual([{ areas: [{ id: 'a1', name: 'Frontend' }, { name: 'Backend' }] }]));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save task' })).toBeEnabled());
    save();
    await waitFor(() => expect(bodies(fetchMock, 'PATCH', '/api/tasks/t1')).toEqual([{ area: 'Backend' }]));
  });

  it('"Add new…" is cancelled with Escape, and that Escape does not cancel the form', async () => {
    mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes());
    await edit();
    fireEvent.click(await screen.findByRole('button', { name: 'Area: None' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add new…' }));
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'New area' }), { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Area: None' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Title' })).toBeInTheDocument();
  });

  it('the date popover stays inside the window at the right edge and follows scrolling', async () => {
    mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes());
    await edit();
    const value = (await screen.findByRole('group', { name: 'End' })).querySelector('button')!;
    let left = 1300;
    value.getBoundingClientRect = () => ({ left, right: left + 150, top: 300, bottom: 330, width: 150, height: 30, x: left, y: 300, toJSON: () => ({}) }) as DOMRect;
    const ow = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');
    const oh = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => 260 });
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 240 });
    try {
      window.innerWidth = 1440;
      window.innerHeight = 900;
      fireEvent.click(value);
      const pop = screen.getByRole('dialog', { name: 'End calendar' });
      expect(pop.parentElement).toBe(document.body);
      expect(parseFloat(pop.style.left) + 260).toBeLessThanOrEqual(1440);
      expect(parseFloat(pop.style.top)).toBeGreaterThan(330);
      left = 1000;
      act(() => {
        window.dispatchEvent(new Event('scroll'));
      });
      expect(parseFloat(pop.style.left)).toBe(1000);
    } finally {
      if (ow) Object.defineProperty(HTMLElement.prototype, 'offsetWidth', ow);
      if (oh) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', oh);
    }
  });

  it('the date popover flips above the field when there is no room below', async () => {
    mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes());
    await edit();
    const value = (await screen.findByRole('group', { name: 'Start' })).querySelector('button')!;
    value.getBoundingClientRect = () => ({ left: 1100, right: 1250, top: 800, bottom: 830, width: 150, height: 30, x: 1100, y: 800, toJSON: () => ({}) }) as DOMRect;
    const oh = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 240 });
    try {
      window.innerHeight = 900;
      fireEvent.click(value);
      expect(parseFloat(screen.getByRole('dialog', { name: 'Start calendar' }).style.top)).toBeLessThan(800);
    } finally {
      if (oh) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', oh);
    }
  });
});

describe('Task edit form: the same form as New task', () => {
  const formShape = () => {
    const form = screen.getByRole('region', { name: /^(New|Edit) task$/ });
    return {
      keys: [...form.querySelectorAll('.gp-tp__grid .gp-tp__key')].map((k) => k.textContent),
      sections: within(form).getAllByRole('region').map((r) => r.getAttribute('aria-label')),
      buttons: within(form.querySelector('.gp-tp__foot') as HTMLElement).getAllByRole('button').map((b) => b.textContent),
      title: within(form).getByRole('textbox', { name: 'Title' }).getAttribute('placeholder'),
    };
  };
  const dependsOn = [{ depId: 'dep1', id: 't2', title: 'Write tests', kind: 'task', bad: false }];

  it('edit and New task have the same rows, sections and footer; only the button label differs', async () => {
    mount(<NewTask slug="acme" milestoneId="m1" />, { '/api/projects/acme': projectTree() });
    await screen.findByRole('button', { name: 'Milestone: Beta' });
    const create = formShape();
    cleanup();
    mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes({ dependsOn: dependsOn as never }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit task' }));
    await screen.findByRole('button', { name: 'Milestone: Beta' });
    const edit = formShape();
    expect(create.keys).toEqual(['Milestone', 'Area', 'Start', 'End', 'Length', 'Priority', 'Done by', 'Depends on']);
    expect(edit.keys).toEqual(create.keys);
    expect(edit.sections).toEqual(create.sections);
    expect(edit.title).toEqual(create.title);
    expect(create.buttons).toEqual(['Cancel', 'Create task']);
    expect(edit.buttons).toEqual(['Cancel', 'Save task']);
  });

  it('Cancel goes back to reading without a request', async () => {
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes());
    fireEvent.click(await screen.findByRole('button', { name: 'Edit task' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('heading', { name: 'Draft the spec' })).toBeInTheDocument();
    expect(fetchMock.mock.calls.filter(([, i]) => i?.method && i.method !== 'GET')).toEqual([]);
  });

  it('to-dos are edited inline like in New task: rename, add, remove go out on Save', async () => {
    const todos = [todo({ id: 'd1', title: 'First' }), todo({ id: 'd2', title: 'Second', ord: 1 })];
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, {
      ...taskRoutes({ todos }),
      'PATCH /api/todos/d1': {},
      'DELETE /api/todos/d2': { ok: true },
      'POST /api/tasks/t1/todos': [{ id: 'd3' }],
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit task' }));
    const first = screen.getByRole('textbox', { name: 'To-do 1' });
    expect(first).toHaveValue('First');
    fireEvent.change(first, { target: { value: 'First, renamed' } });
    const second = screen.getByRole('textbox', { name: 'To-do 2' });
    fireEvent.change(second, { target: { value: '' } });
    fireEvent.keyDown(second, { key: 'Backspace' });
    expect(screen.queryByRole('textbox', { name: 'To-do 2' })).toBeNull();
    const add = screen.getByRole('textbox', { name: 'Add a to-do' });
    fireEvent.change(add, { target: { value: 'Third' } });
    fireEvent.keyDown(add, { key: 'Enter' });
    expect(screen.getByRole('textbox', { name: 'To-do 2' })).toHaveValue('Third');
    expect(fetchMock.mock.calls.filter(([, i]) => i?.method && i.method !== 'GET')).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Save task' }));
    await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/tasks/t1/todos')).toEqual([{ todos: [{ title: 'Third' }] }]));
    expect(bodies(fetchMock, 'PATCH', '/api/todos/d1')).toEqual([{ title: 'First, renamed' }]);
    expect(bodies(fetchMock, 'DELETE', '/api/todos/d2')).toHaveLength(1);
    expect(bodies(fetchMock, 'PATCH', '/api/tasks/t1')).toEqual([]);
  });

  it('to-dos show in the same blocks as the To-dos tab; a new one joins the last block', async () => {
    const todos = [todo({ id: 'd1', title: 'First' }), todo({ id: 'd2', title: 'Second', ord: 1, after: ['d1'], state: 'locked' })];
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, {
      ...taskRoutes({ todos }),
      'POST /api/tasks/t1/todos': [{ id: 'd3' }],
      'PATCH /api/todos/d3': {},
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit task' }));
    const form = screen.getByRole('region', { name: 'To-do' });
    expect(form.querySelectorAll('.gp-todos__gap')).toHaveLength(1);
    expect(screen.getByRole('textbox', { name: 'To-do 2' }).closest('li')).toHaveAttribute('data-block', '1');
    const add = screen.getByRole('textbox', { name: 'Add a to-do' });
    fireEvent.change(add, { target: { value: 'Third' } });
    fireEvent.keyDown(add, { key: 'Enter' });
    expect(screen.getByRole('textbox', { name: 'To-do 3' }).closest('li')).toHaveAttribute('data-block', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Save task' }));
    await waitFor(() => expect(bodies(fetchMock, 'PATCH', '/api/todos/d3')).toEqual([{ after: ['d1'] }]));
    expect(bodies(fetchMock, 'POST', '/api/tasks/t1/todos')).toEqual([{ todos: [{ title: 'Third' }] }]);
  });

  it('context links: remove an existing one and add one, sent on Save', async () => {
    const ctx = { id: 'c1', taskId: 't1', role: 'context', kind: 'link', title: 'Spec', url: 'https://x.io/spec', ref: null, state: null, actor: null, at: '', archivedAt: null };
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, {
      ...taskRoutes({ context: [ctx] as never }),
      'DELETE /api/attachments/c1': { ok: true },
      'POST /api/tasks/t1/attachments': { id: 'c2' },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit task' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Spec' }));
    fireEvent.click(screen.getByRole('button', { name: 'Link' }));
    const url = screen.getByRole('textbox', { name: 'Link address' });
    fireEvent.change(url, { target: { value: 'https://example.com/notes' } });
    fireEvent.keyDown(url, { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: 'Save task' }));
    await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/tasks/t1/attachments')).toEqual([{ role: 'context', url: 'https://example.com/notes' }]));
    expect(bodies(fetchMock, 'DELETE', '/api/attachments/c1')).toHaveLength(1);
  });

  it('a retry after a partial failure does not repeat what was saved', async () => {
    let fail = true;
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, {
      ...taskRoutes(),
      'POST /api/tasks/t1/todos': [{ id: 'd9' }],
      'POST /api/dependencies': () => (fail ? Response.json({ error: { code: 'invalid', message: 'dependency cycle: a → b' } }, { status: 400 }) : {}),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit task' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'New name' } });
    const add = screen.getByRole('textbox', { name: 'Add a to-do' });
    fireEvent.change(add, { target: { value: 'One more' } });
    fireEvent.keyDown(add, { key: 'Enter' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add dependency' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Add dependency' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Write tests' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save task' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Would create a loop');
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Save task' }));
    await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/dependencies')).toHaveLength(2));
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Title' })).toBeNull());
    expect(bodies(fetchMock, 'PATCH', '/api/tasks/t1')).toHaveLength(1);
    expect(bodies(fetchMock, 'POST', '/api/tasks/t1/todos')).toHaveLength(1);
  });
});

const tomorrow = () => addDays(today(), 1);
const grp = (name: string) => within(screen.getByRole('group', { name }));

describe('NewTask', () => {
  const routes = { '/api/projects/acme': projectTree(), 'POST /api/milestones/m1/tasks': treeTask({ id: 'tNew' }), 'POST /api/inbox/i1/triage': { item: {}, created: { entity: 'task', id: 'tInbox' } } };

  const inboxOf = (items: unknown[]) => ({ count: items.length, items });
  const NOW = new Date().toISOString();

  it('multiline inbox item: empty title, Context filled, chips set the title', async () => {
    const user = userEvent.setup();
    const long = 'x'.repeat(70);
    const { fetchMock } = mount(<NewTask slug="acme" milestoneId="m1" inboxId="i1" />, {
      ...routes,
      '/api/inbox': inboxOf([{ id: 'i1', text: `Idea\nSecond line\n${long}\nd\ne\nf`, title: 'Idea', lines: 6, by: 'you', at: NOW }]),
    });
    const title = await screen.findByPlaceholderText('Pick a title');
    expect(title).toHaveValue('');
    expect(title).toHaveFocus();
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Context' })).toHaveTextContent('IdeaSecond line'));
    expect(screen.getByRole('button', { name: 'Create task' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'e' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'f' })).toBeNull();
    expect(screen.getByRole('button', { name: `${'x'.repeat(60)}…` })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: `${'x'.repeat(60)}…` }));
    expect(title).toHaveValue(long);
    await user.click(screen.getByRole('button', { name: 'Second line' }));
    expect(title).toHaveValue('Second line');
    expect(screen.getByRole('button', { name: 'Create task' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Create task' }));
    await waitFor(() =>
      expect(bodies(fetchMock, 'POST', '/api/inbox/i1/triage')[0]).toMatchObject({ as: 'task', task: { title: 'Second line', description: expect.stringContaining('Idea\n\nSecond line') } }),
    );
  });

  it('single-line item behaves as today', async () => {
    mount(<NewTask slug="acme" milestoneId="m1" inboxId="i1" title="Buy milk" />, {
      ...routes,
      '/api/inbox': inboxOf([{ id: 'i1', text: 'Buy milk', title: 'Buy milk', lines: 1, by: 'you', at: NOW }]),
    });
    expect(await screen.findByDisplayValue('Buy milk')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Buy milk' })).toBeNull();
    expect(screen.queryByPlaceholderText('Pick a title')).toBeNull();
  });

  it('dates default to tomorrow, one day long, never empty', () => {
    mount(<NewTask slug="acme" milestoneId="m1" />, routes);
    expect(grp('Start').getByRole('button', { name: /,/ })).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('YYYY-MM-DD')).toBeNull();
  });

  it('creates with a title and the default dates, then opens the new task', async () => {
    const { fetchMock } = mount(<NewTask slug="acme" milestoneId="m1" />, routes);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Ship it' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create task' }));
    await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/milestones/m1/tasks')).toEqual([{ title: 'Ship it', start: tomorrow(), end: tomorrow() }]));
    await waitFor(() => expect(screen.getByTestId('search').textContent).toContain('task=tNew'));
  });

  it('New task uses default_task_days for its end date', async () => {
    const { fetchMock } = mount(<NewTask slug="acme" milestoneId="m1" />, { ...routes, '/api/settings': { ...settingsFixture, default_task_days: 7 } });
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Ship it' } });
    await waitFor(() => expect(grp('End').getByRole('button', { name: /,/ })).toHaveTextContent(String(Number(addDays(tomorrow(), 6).slice(8)))));
    fireEvent.click(screen.getByRole('button', { name: 'Create task' }));
    await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/milestones/m1/tasks')).toEqual([{ title: 'Ship it', start: tomorrow(), end: addDays(tomorrow(), 6) }]));
  });

  it('moving Start keeps the length; End only changes the end', async () => {
    const { fetchMock } = mount(<NewTask slug="acme" milestoneId="m1" />, routes);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Ship it' } });
    fireEvent.click(grp('End').getByRole('button', { name: 'Next day' }));
    fireEvent.click(grp('Start').getByRole('button', { name: 'Next day' }));
    fireEvent.keyDown(screen.getByLabelText('Title'), { key: 'Enter', ctrlKey: true });
    await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/milestones/m1/tasks')).toEqual([{ title: 'Ship it', start: addDays(tomorrow(), 1), end: addDays(tomorrow(), 2) }]));
  });

  it('sends context, one-line to-dos and links; mod+enter creates', async () => {
    const { fetchMock } = mount(<NewTask slug="acme" milestoneId="m1" />, routes);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Ship it' } });
    const ctx = screen.getByRole('textbox', { name: 'Context' });
    ctx.textContent = 'Short, user-facing.';
    fireEvent.input(ctx);
    const add = screen.getByRole('textbox', { name: 'Add a to-do' });
    fireEvent.change(add, { target: { value: 'one' } });
    fireEvent.keyDown(add, { key: 'Enter' });
    fireEvent.change(add, { target: { value: 'two' } });
    fireEvent.keyDown(add, { key: 'Enter' });
    expect(screen.getByRole('textbox', { name: 'To-do 1' })).toHaveValue('one');
    expect(add).toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: 'Link' }));
    const url = screen.getByRole('textbox', { name: 'Link address' });
    fireEvent.change(url, { target: { value: 'https://example.com/spec' } });
    fireEvent.keyDown(url, { key: 'Enter' });
    fireEvent.keyDown(screen.getByLabelText('Title'), { key: 'Enter', ctrlKey: true });
    await waitFor(() =>
      expect(bodies(fetchMock, 'POST', '/api/milestones/m1/tasks')).toEqual([
        {
          title: 'Ship it',
          start: tomorrow(),
          end: tomorrow(),
          description: 'Short, user-facing.',
          todos: [{ title: 'one' }, { title: 'two' }],
          links: [{ url: 'https://example.com/spec' }],
        },
      ]),
    );
  });

  it('Backspace on an empty to-do row removes it', () => {
    mount(<NewTask slug="acme" milestoneId="m1" />, routes);
    const add = screen.getByRole('textbox', { name: 'Add a to-do' });
    fireEvent.change(add, { target: { value: 'one' } });
    fireEvent.keyDown(add, { key: 'Enter' });
    const row = screen.getByRole('textbox', { name: 'To-do 1' });
    fireEvent.change(row, { target: { value: '' } });
    fireEvent.keyDown(row, { key: 'Backspace' });
    expect(screen.queryByRole('textbox', { name: 'To-do 1' })).toBeNull();
  });

  it('Context is above To-do', () => {
    mount(<NewTask slug="acme" milestoneId="m1" />, routes);
    const order = screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'));
    expect(order.indexOf('Context')).toBeLessThan(order.indexOf('To-do'));
  });

  it('End cannot be set before Start', () => {
    mount(<NewTask slug="acme" milestoneId="m1" />, routes);
    expect(grp('End').getByRole('button', { name: 'Previous day' })).toBeDisabled();
  });

  it('has a Cancel button', () => {
    mount(<NewTask slug="acme" milestoneId="m1" />, routes);
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  it('a double Enter creates one task', async () => {
    const slow = { ...routes, 'POST /api/milestones/m1/tasks': async () => (await new Promise((r) => setTimeout(r, 30)), treeTask({ id: 'tNew' })) };
    const { fetchMock } = mount(<NewTask slug="acme" milestoneId="m1" />, slow);
    const title = screen.getByLabelText('Title');
    fireEvent.change(title, { target: { value: 'Ship it' } });
    fireEvent.keyDown(title, { key: 'Enter', ctrlKey: true });
    fireEvent.keyDown(title, { key: 'Enter', ctrlKey: true });
    await waitFor(() => expect(screen.getByTestId('search').textContent).toContain('task=tNew'));
    expect(bodies(fetchMock, 'POST', '/api/milestones/m1/tasks')).toHaveLength(1);
  });

  it('inbox prefill triages as a task', async () => {
    const { fetchMock } = mount(<NewTask slug="acme" milestoneId="m1" title="From inbox" inboxId="i1" />, routes);
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('From inbox');
    fireEvent.click(screen.getByRole('button', { name: 'Create task' }));
    await waitFor(() =>
      expect(bodies(fetchMock, 'POST', '/api/inbox/i1/triage')).toEqual([{ as: 'task', milestoneId: 'm1', task: { title: 'From inbox', start: tomorrow(), end: tomorrow() } }]),
    );
    await waitFor(() => expect(screen.getByTestId('search').textContent).toContain('task=tInbox'));
  });

  it('shows the draft bar from the start', async () => {
    const { useDraftBar } = await import('../src/pane/draftBar');
    let seen: unknown;
    function Watch() {
      seen = useDraftBar();
      return null;
    }
    mount(
      <>
        <NewTask slug="acme" milestoneId="m1" />
        <Watch />
      </>,
      routes,
    );
    expect(seen).toEqual({ start: tomorrow(), end: tomorrow(), milestoneId: 'm1' });
    fireEvent.click(grp('End').getByRole('button', { name: 'Next day' }));
    expect(seen).toEqual({ start: tomorrow(), end: addDays(tomorrow(), 1), milestoneId: 'm1' });
  });
});

describe('NewTask without milestones', () => {
  const empty = () => ({ ...projectTree(), milestones: [] }) as unknown as ReturnType<typeof projectTree>;

  it('asks to create a milestone first, then continues with the task form', async () => {
    const { fetchMock } = mount(<NewTask slug="acme" />, {
      '/api/projects/acme': empty(),
      'POST /api/projects/acme/milestones': { id: 'mNew', name: 'First release' },
      'POST /api/milestones/mNew/tasks': treeTask({ id: 'tNew' }),
    });
    expect(await screen.findByRole('region', { name: 'Create a milestone first' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create task' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'New milestone…' }));
    const pop = within(screen.getByRole('dialog', { name: 'New milestone' }));
    fireEvent.change(pop.getByRole('textbox', { name: 'Milestone name' }), { target: { value: 'First release' } });
    fireEvent.click(pop.getByRole('button', { name: 'Create milestone' }));
    await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/projects/acme/milestones')).toEqual([{ name: 'First release', start: today(), due: addDays(today(), 14), color: '#6E7CF5', status: 'planned' }]));
    const title = await screen.findByRole('textbox', { name: 'Title' });
    fireEvent.change(title, { target: { value: 'Ship it' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create task' }));
    await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/milestones/mNew/tasks')).toHaveLength(1));
  });
});

describe('Milestone popover (New task)', () => {
  const open = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Milestone: Beta' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add new…' }));
    return within(screen.getByRole('dialog', { name: 'New milestone' }));
  };
  const routes = (post: unknown = { id: 'm9', name: 'Docs' }) => ({ '/api/projects/acme': projectTree(), 'POST /api/projects/acme/milestones': post });
  const lastDue = () => {
    const d = addDays('2026-12-01', 14);
    return d < tomorrow() ? tomorrow() : d;
  };

  it('opens from "Add new…" in a fixed layer on body, name focused, with suggested due, next free colour and Planned', async () => {
    mount(<NewTask slug="acme" milestoneId="m1" />, routes());
    const pop = await open();
    const el = screen.getByRole('dialog', { name: 'New milestone' });
    expect(el.parentElement).toBe(document.body);
    expect(pop.getByRole('textbox', { name: 'Milestone name' })).toHaveFocus();
    fireEvent.click(pop.getByRole('button', { name: 'Milestone colour' }));
    expect(within(screen.getByRole('dialog', { name: 'Milestone colour' })).getByRole('radio', { name: 'Current colour' })).toBeChecked();
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Milestone colour' }), { key: 'Escape' });
    expect(screen.getByRole('dialog', { name: 'New milestone' })).toBeInTheDocument();
    expect(pop.getByRole('radio', { name: 'Planned' })).toBeChecked();
    fireEvent.click(within(pop.getByRole('group', { name: 'Milestone due' })).getAllByRole('button')[0]!);
    const cal = await screen.findByRole('dialog', { name: 'Milestone due calendar' });
    expect(within(cal).getByRole('button', { pressed: true })).toHaveAttribute('data-date', lastDue());
  });

  it('creates with name, due, colour and status, then selects the new milestone and closes', async () => {
    const { fetchMock } = mount(<NewTask slug="acme" milestoneId="m1" />, routes());
    const pop = await open();
    fireEvent.change(pop.getByRole('textbox', { name: 'Milestone name' }), { target: { value: ' Docs ' } });
    fireEvent.click(pop.getByRole('button', { name: 'Milestone colour' }));
    fireEvent.mouseDown(screen.getByRole('radio', { name: 'Red' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Red' }));
    expect(screen.getByRole('dialog', { name: 'New milestone' })).toBeInTheDocument();
    fireEvent.click(pop.getByRole('radio', { name: 'Active' }));
    fireEvent.click(within(pop.getByRole('group', { name: 'Milestone due' })).getByRole('button', { name: 'Next day' }));
    fireEvent.click(pop.getByRole('button', { name: 'Create milestone' }));
    await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/projects/acme/milestones')).toEqual([{ name: 'Docs', start: afterLast(addDays(lastDue(), 1)), due: addDays(lastDue(), 1), color: '#E66E68', status: 'active' }]));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'New milestone' })).toBeNull());
  });

  it('Enter submits and Escape closes', async () => {
    const { fetchMock } = mount(<NewTask slug="acme" milestoneId="m1" />, routes());
    let pop = await open();
    fireEvent.keyDown(pop.getByRole('textbox', { name: 'Milestone name' }), { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'New milestone' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Milestone: Beta' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add new…' }));
    pop = within(screen.getByRole('dialog', { name: 'New milestone' }));
    const name = pop.getByRole('textbox', { name: 'Milestone name' });
    fireEvent.change(name, { target: { value: 'Docs' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/projects/acme/milestones')).toHaveLength(1));
  });

  it('shows the engine error inside the popover and stays open', async () => {
    mount(<NewTask slug="acme" milestoneId="m1" />, routes(Response.json({ error: { code: 'invalid', message: 'due must be a date' } }, { status: 400 })));
    const pop = await open();
    fireEvent.change(pop.getByRole('textbox', { name: 'Milestone name' }), { target: { value: 'Docs' } });
    fireEvent.click(pop.getByRole('button', { name: 'Create milestone' }));
    expect(await pop.findByRole('alert')).toHaveTextContent('due must be a date');
    expect(screen.getByRole('dialog', { name: 'New milestone' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Milestone: Beta' })).toBeInTheDocument();
  });
});

describe('NewTask dependencies', () => {
  it('a milestone dependency is added after the task is created; task dependencies go in the body', async () => {
    const { fetchMock } = mount(<NewTask slug="acme" milestoneId="m1" />, {
      '/api/projects/acme': projectTree(),
      'POST /api/milestones/m1/tasks': treeTask({ id: 'tNew' }),
      'POST /api/dependencies': {},
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Ship it' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add dependency' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Add dependency' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Launch done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add dependency' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Write tests' }));
    expect(screen.getByText('Launch done')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Create task' }));
    await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/milestones/m1/tasks')[0]).toMatchObject({ after: ['t2'] }));
    await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/dependencies')).toEqual([{ fromTaskId: 'tNew', milestoneId: 'm2' }]));
  });

  it('the title field autofocuses with a "Task name" placeholder', () => {
    mount(<NewTask slug="acme" milestoneId="m1" />, { '/api/projects/acme': projectTree() });
    const title = screen.getByRole('textbox', { name: 'Title' });
    expect(title).toHaveFocus();
    expect(title).toHaveAttribute('placeholder', 'Task name');
  });
});

describe('NewMilestone', () => {
  it('creates with a name and a never-empty due date (default two weeks out)', async () => {
    const { fetchMock: f } = mount(<NewMilestone slug="acme" />, { 'POST /api/projects/acme/milestones': { id: 'mNew' } });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Beta' } });
    fireEvent.click(grp('Due').getByRole('button', { name: 'Next day' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Active' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create milestone' }));
    await waitFor(() => expect(bodies(f, 'POST', '/api/projects/acme/milestones')).toEqual([{ name: 'Beta', start: today(), due: addDays(today(), 15), status: 'active' }]));
  });

  it('defaults the due date to two weeks after the last milestone', async () => {
    const { fetchMock: f } = mount(<NewMilestone slug="acme" />, { '/api/projects/acme': projectTree(), 'POST /api/projects/acme/milestones': { id: 'mNew' } });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Docs' } });
    const expected = addDays('2026-12-01', 14) < tomorrow() ? tomorrow() : addDays('2026-12-01', 14);
    expect(screen.queryByRole('grid')).toBeNull();
    const value = grp('Due').getByRole('button', { expanded: false });
    await waitFor(() => expect(value.textContent).not.toBe(''));
    fireEvent.click(value);
    await waitFor(() => expect(within(screen.getByRole('dialog', { name: 'Due calendar' })).getByRole('button', { pressed: true })).toHaveAttribute('data-date', expected));
    fireEvent.click(screen.getByRole('button', { name: 'Create milestone' }));
    await waitFor(() => expect(bodies(f, 'POST', '/api/projects/acme/milestones')).toEqual([{ name: 'Docs', start: afterLast(expected), due: expected }]));
  });

  it('a double Enter creates one milestone', async () => {
    const { fetchMock } = mount(<NewMilestone slug="acme" />, {
      'POST /api/projects/acme/milestones': async () => (await new Promise((r) => setTimeout(r, 30)), { id: 'mNew' }),
    });
    const name = screen.getByLabelText('Name');
    fireEvent.change(name, { target: { value: 'Beta' } });
    fireEvent.keyDown(name, { key: 'Enter', ctrlKey: true });
    fireEvent.keyDown(name, { key: 'Enter', ctrlKey: true });
    await new Promise((r) => setTimeout(r, 80));
    expect(bodies(fetchMock, 'POST', '/api/projects/acme/milestones')).toHaveLength(1);
  });
});

describe('Task pane: edit mode, durations, deliverables, to-do menu, log (QA round 1)', () => {
  const att = (id: string, extra: object = {}) => ({ id, taskId: 't1', role: 'deliverable', kind: 'pr', title: 'Release workflow', url: `https://github.com/o/r/pull/41`, ref: '#41', state: 'merged', actor: null, at: '', archivedAt: null, ...extra });

  it('opens read-only: title is text; "Edit task" opens the form, Cancel goes back', async () => {
    mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes());
    expect(await screen.findByRole('heading', { name: 'Draft the spec' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Title' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit task' }));
    expect(screen.getByRole('region', { name: 'Edit task' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Draft the spec');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('textbox', { name: 'Title' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Edit task' })).toBeInTheDocument();
  });

  it('the header shows the milestone name', async () => {
    mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes());
    expect(await screen.findByText('Beta', { selector: '.gp-tp__crumb-name' })).toBeInTheDocument();
  });

  it('a to-do checkbox works while not editing', async () => {
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes({ todos: [todo({ id: 'd1', title: 'First', state: 'next' })] }));
    fireEvent.click(await screen.findByRole('tab', { name: /To-dos/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'First' }));
    await waitFor(() => expect(bodies(fetchMock, 'PATCH', '/api/todos/d1')).toEqual([{ done: true }]));
    expect(screen.queryByRole('textbox', { name: 'Title' })).toBeNull();
  });

  it('Esc in edit mode leaves edit mode and keeps the pane; the next Esc reaches the app', async () => {
    const closed = vi.fn();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closed();
    window.addEventListener('keydown', onKey);
    try {
      mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes());
      fireEvent.click(await screen.findByRole('button', { name: 'Edit task' }));
      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(screen.queryByRole('textbox', { name: 'Title' })).toBeNull();
      expect(closed).not.toHaveBeenCalled();
      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(closed).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener('keydown', onKey);
    }
  });

  it('the e key opens the form when focus is not in a field; it never throws edits away', async () => {
    mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes());
    await screen.findByRole('button', { name: 'Edit task' });
    fireEvent.keyDown(document.body, { key: 'e' });
    const title = screen.getByRole('textbox', { name: 'Title' });
    fireEvent.keyDown(title, { key: 'e' });
    expect(screen.getByRole('textbox', { name: 'Title' })).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: 'e' });
    expect(screen.getByRole('textbox', { name: 'Title' })).toBeInTheDocument();
  });

  it('read-only Details lists Milestone, Area, Start, End, Priority, Done by, Depends on, Blocks; no length text', async () => {
    const dependsOn = [{ depId: 'dep1', id: 't2', title: 'Write tests', kind: 'task', bad: false }];
    const blocks = [{ depId: 'dep2', id: 't3', title: 'Ship docs', kind: 'task', bad: false }];
    mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes({ dependsOn: dependsOn as never, blocks: blocks as never, priority: 'p1', executor: 'ai' }));
    const grid = await screen.findByRole('region', { name: 'Attributes' });
    expect(within(grid).getAllByRole('term').map((t) => t.textContent)).toEqual(['Milestone', 'Area', 'Start', 'End', 'Priority', 'Done by', 'Depends on', 'Blocks']);
    const values = within(grid).getAllByRole('definition').map((d) => d.textContent);
    expect(values).toEqual(['Beta', 'None', 'Fri, Nov 20', 'Wed, Nov 25', 'P1', 'AI', 'Write tests', 'Ship docs']);
    expect(grid.textContent).not.toMatch(/days?\b/);
    expect(screen.queryByRole('button', { name: 'Remove Write tests' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Link' })).toBeNull();
  });

  it('read-only Context renders the description as text', async () => {
    mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes({ description: 'Hello **world**' }));
    const ctx = await screen.findByRole('region', { name: 'Context' });
    expect(ctx.querySelector('strong')?.textContent).toBe('world');
    expect(within(ctx).queryByRole('textbox')).toBeNull();
  });

  it('edit mode: Length 7d sets end = start + 6; none is selected when the dates match no preset', async () => {
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes());
    fireEvent.click(await screen.findByRole('button', { name: 'Edit task' }));
    const len = within(screen.getByRole('radiogroup', { name: 'Length' }));
    expect(len.getAllByRole('radio').map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false']);
    fireEvent.click(len.getByRole('radio', { name: '7d' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save task' }));
    await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/tasks/t1/reschedule')).toEqual([{ start: '2026-11-20', end: '2026-11-26', cascade: false }]));
  });

  it('adding a deliverable posts role deliverable', async () => {
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, { ...taskRoutes(), 'POST /api/tasks/t1/attachments': att('a9') });
    const add = await screen.findByPlaceholderText('Add a link, commit or PR…');
    fireEvent.change(add, { target: { value: 'github.com/o/r/pull/41' } });
    fireEvent.keyDown(add, { key: 'Enter' });
    await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/tasks/t1/attachments')).toEqual([{ role: 'deliverable', url: 'https://github.com/o/r/pull/41' }]));
  });

  it('empty Deliverables keeps its one line and the add field', async () => {
    mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes());
    const sec = await screen.findByRole('region', { name: 'Deliverables' });
    expect(within(sec).getByText('Commits, pull requests and files land here when the work ships.')).toBeInTheDocument();
    expect(within(sec).getByPlaceholderText('Add a link, commit or PR…')).toBeInTheDocument();
  });

  it('editing a deliverable PATCHes /api/attachments/<id>; Esc cancels', async () => {
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, { ...taskRoutes({ deliverables: [att('a1')] as never }), 'PATCH /api/attachments/a1': att('a1') });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Release workflow' }));
    let title = screen.getByRole('textbox', { name: 'Link title' });
    expect(title).toHaveFocus();
    fireEvent.change(title, { target: { value: 'Nope' } });
    fireEvent.keyDown(title, { key: 'Escape' });
    expect(screen.queryByRole('textbox', { name: 'Link title' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Release workflow' }));
    title = screen.getByRole('textbox', { name: 'Link title' });
    fireEvent.change(title, { target: { value: 'Release workflow with provenance' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Link URL' }), { target: { value: 'https://github.com/o/r/pull/42' } });
    fireEvent.keyDown(title, { key: 'Enter' });
    await waitFor(() => expect(bodies(fetchMock, 'PATCH', '/api/attachments/a1')).toEqual([{ title: 'Release workflow with provenance', url: 'https://github.com/o/r/pull/42' }]));
    expect(bodies(fetchMock, 'PATCH', '/api/attachments/a1')).toHaveLength(1);
  });

  it('removing a deliverable shows "Deliverable removed" with Undo; it is detached when the Undo expires', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, {
        ...taskRoutes({ deliverables: [att('a1'), att('a2', { title: 'Second', url: 'https://x.io/2' })] as never }),
        'DELETE /api/attachments/a1': { ok: true },
        'DELETE /api/attachments/a2': { ok: true },
      });
      fireEvent.click(await screen.findByRole('button', { name: 'Remove Release workflow' }));
      expect(screen.getByText('Deliverable removed')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      expect(screen.getByText('Release workflow')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Remove Second' }));
      expect(bodies(fetchMock, 'DELETE', '/api/attachments/a2')).toEqual([]);
      act(() => {
        vi.advanceTimersByTime(6100);
      });
      await waitFor(() => expect(bodies(fetchMock, 'DELETE', '/api/attachments/a2')).toHaveLength(1));
      expect(bodies(fetchMock, 'DELETE', '/api/attachments/a1')).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('context links can be removed in the edit form only', async () => {
    const ctx = att('c1', { role: 'context', kind: 'link', title: 'Spec', url: 'https://x.io/spec', ref: null, state: null });
    mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes({ context: [ctx] as never }));
    await screen.findByText('Spec');
    expect(screen.queryByRole('button', { name: 'Remove Spec' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit task' }));
    expect(screen.getByRole('button', { name: 'Remove Spec' })).toBeInTheDocument();
  });

  it('the to-do … menu offers Rename, Depends on…, Remove', async () => {
    const todos = [todo({ id: 'd1', title: 'First', state: 'next' }), todo({ id: 'd2', title: 'Second', ord: 1 })];
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, { ...taskRoutes({ todos }), 'PATCH /api/todos/d2': {} });
    fireEvent.click(await screen.findByRole('tab', { name: /To-dos/ }));
    fireEvent.click(screen.getAllByRole('button', { name: 'To-do actions' })[1]!);
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Rename', 'Depends on…', 'Remove']);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
    const input = screen.getByRole('textbox', { name: 'Rename to-do' });
    fireEvent.change(input, { target: { value: 'Second, renamed' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(bodies(fetchMock, 'PATCH', '/api/todos/d2')).toEqual([{ title: 'Second, renamed' }]));
  });

  it('to-do Depends on… toggles another to-do in "after"', async () => {
    const todos = [todo({ id: 'd1', title: 'First', state: 'next' }), todo({ id: 'd2', title: 'Second', ord: 1 })];
    const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, { ...taskRoutes({ todos }), 'PATCH /api/todos/d2': {} });
    fireEvent.click(await screen.findByRole('tab', { name: /To-dos/ }));
    fireEvent.click(screen.getAllByRole('button', { name: 'To-do actions' })[1]!);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Depends on…' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Second depends on' })).getByRole('button', { name: 'First' }));
    await waitFor(() => expect(bodies(fetchMock, 'PATCH', '/api/todos/d2')).toEqual([{ after: ['d1'] }]));
  });

  it('to-do Depends on… rolls the toggle back when the engine refuses', async () => {
    const todos = [todo({ id: 'd1', title: 'First', state: 'next' }), todo({ id: 'd2', title: 'Second', ord: 1 })];
    const refuse = () => Response.json({ error: { code: 'conflict', message: 'cycle' } }, { status: 409 });
    mount(<TaskPane taskId="t1" slug="acme" />, { ...taskRoutes({ todos }), 'PATCH /api/todos/d2': refuse });
    fireEvent.click(await screen.findByRole('tab', { name: /To-dos/ }));
    fireEvent.click(screen.getAllByRole('button', { name: 'To-do actions' })[1]!);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Depends on…' }));
    const btn = within(screen.getByRole('group', { name: 'Second depends on' })).getByRole('button', { name: 'First' });
    fireEvent.click(btn);
    await waitFor(() => expect(btn).toHaveAttribute('aria-pressed', 'false'));
  });

  it('to-do Remove shows Undo, then DELETEs when it expires', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, { ...taskRoutes({ todos: [todo({ id: 'd1', title: 'First' })] }), 'DELETE /api/todos/d1': { ok: true } });
      fireEvent.click(await screen.findByRole('tab', { name: /To-dos/ }));
      fireEvent.click(screen.getByRole('button', { name: 'To-do actions' }));
      fireEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));
      expect(screen.getByText('To-do removed')).toBeInTheDocument();
      expect(bodies(fetchMock, 'DELETE', '/api/todos/d1')).toEqual([]);
      act(() => {
        vi.advanceTimersByTime(6100);
      });
      await waitFor(() => expect(bodies(fetchMock, 'DELETE', '/api/todos/d1')).toHaveLength(1));
    } finally {
      vi.useRealTimers();
    }
  });

  it('a removed to-do fades and collapses; Undo brings it back', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes({ todos: [todo({ id: 'd1', title: 'First' }), todo({ id: 'd2', title: 'Second', ord: 1 })] }));
      fireEvent.click(await screen.findByRole('tab', { name: /To-dos/ }));
      const li = () => document.querySelector('[data-todo="d1"], [data-todo-leaving="d1"]');
      expect(li()).toHaveAttribute('data-state', 'open');
      fireEvent.click(screen.getAllByRole('button', { name: 'To-do actions' })[0]!);
      fireEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));
      expect(li()).toHaveAttribute('data-state', 'closing');
      act(() => void vi.advanceTimersByTime(MOTION.d1 + MOTION.d2));
      expect(li()).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
      expect(li()).toHaveAttribute('data-state', 'open');
    } finally {
      vi.useRealTimers();
    }
  });

  it('to-do progress eases with scaleX, not width', async () => {
    mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes({ todos: [todo({ id: 'd1', done: true }), todo({ id: 'd2', ord: 1 })] }));
    fireEvent.click(await screen.findByRole('tab', { name: /To-dos/ }));
    const fill = document.querySelector<HTMLElement>('.gp-tp__bar-fill')!;
    expect(fill.style.transform).toBe('scaleX(0.5)');
    expect(fill.style.width).toBe('');
  });

  it('a new to-do eases in; the ones there on open do not', async () => {
    let todos = [todo({ id: 'd1', title: 'First' })];
    const detail = () => taskDetail({ todos });
    const { qc, fetchMock } = mount(<TaskPane taskId="t1" slug="acme" />, {
      ...taskRoutes(),
      '/api/tasks/t1': () => detail(),
      'POST /api/tasks/t1/todos': () => {
        todos = [...todos, todo({ id: 'd9', title: 'Fresh', ord: 1 })];
        return [todos[1]];
      },
    });
    fireEvent.click(await screen.findByRole('tab', { name: /To-dos/ }));
    expect(document.querySelector('[data-todo="d1"]')).toHaveAttribute('data-state', 'open');
    const add = screen.getByRole('textbox', { name: /to-do/i });
    fireEvent.change(add, { target: { value: 'Fresh' } });
    fireEvent.keyDown(add, { key: 'Enter' });
    await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/tasks/t1/todos')).toHaveLength(1));
    await act(() => qc.invalidateQueries());
    await waitFor(() => expect(document.querySelector('[data-todo="d9"]')).toHaveAttribute('data-state', 'new'));
  });

  it('box-shadow rings use tokens, not raw widths', () => {
    const css = readFileSync('ui/src/pane/task-pane.css', 'utf8');
    expect(css).toContain('box-shadow');
    const raw = [...css.matchAll(/box-shadow:([^;]*);/g)].map((m) => m[1]!).filter((v) => /(^|[\s(-])(?!1px)\d*\.?\d+px/.test(v));
    expect(raw).toEqual([]);
  });

  it('the log … button is visible without hover', async () => {
    const style = document.createElement('style');
    style.textContent = paneCss;
    document.head.appendChild(style);
    try {
      mount(<TaskPane taskId="t1" slug="acme" />, taskRoutes({ log: [{ id: 'l1', text: 'One', by: 'you', at: '2026-11-27T10:00:00.000Z', editedAt: null }] }));
      fireEvent.click(await screen.findByRole('tab', { name: /Execution log/ }));
      const btn = screen.getByRole('button', { name: 'Entry actions' });
      for (let el: HTMLElement | null = btn; el; el = el.parentElement) expect(getComputedStyle(el).opacity || '1').toBe('1');
      expect(paneCss).not.toMatch(/\.gp-log__more\s*\{[^}]*opacity:\s*0/);
    } finally {
      style.remove();
    }
  });

  it('readOnly: no Edit button; to-dos, log and deliverables cannot be changed', async () => {
    const todos = [todo({ id: 'd1', title: 'First', state: 'next' })];
    mount(<TaskPane taskId="t1" slug="acme" readOnly />, {
      '/api/tasks/t1': taskDetail({ todos, deliverables: [att('a1')] as never, log: [{ id: 'l1', text: 'One', by: 'you', at: '2026-11-27T10:00:00.000Z', editedAt: null }] }),
      '/api/projects/acme': projectTree(),
    });
    expect(await screen.findByRole('heading', { name: 'Draft the spec' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit task' })).toBeNull();
    expect(screen.queryByPlaceholderText('Add a link, commit or PR…')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit Release workflow' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Archive task' })).toBeNull();
    fireEvent.keyDown(document.body, { key: 'e' });
    expect(screen.queryByRole('textbox', { name: 'Title' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /To-dos/ }));
    expect(screen.queryByRole('textbox', { name: 'Add a to-do' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'To-do actions' })).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'First' })).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(screen.getByRole('tab', { name: /Execution log/ }));
    expect(screen.queryByRole('textbox', { name: 'Add to the execution log' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Entry actions' })).toBeNull();
  });
});

describe('NewTask length and milestone start', () => {
  const withStart = () => {
    const tree = projectTree();
    (tree.milestones[0] as { start?: string }).start = '2026-12-01';
    return tree;
  };
  const routes = () => ({ '/api/projects/acme': withStart(), 'POST /api/milestones/m1/tasks': treeTask({ id: 'tNew' }), 'POST /api/milestones/m2/tasks': treeTask({ id: 'tNew' }) });
  const at = (d: string) => vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${d}T12:00:00`) });

  it('defaults Start to the milestone start; 7d sets End to start + 6', async () => {
    at('2026-11-29');
    try {
      const { fetchMock } = mount(<NewTask slug="acme" milestoneId="m1" />, routes());
      await waitFor(() => expect(grp('Start').getByRole('button', { name: /Dec 1\b/ })).toBeInTheDocument());
      const len = within(screen.getByRole('radiogroup', { name: 'Length' }));
      expect(len.getByRole('radio', { name: '1d' })).toHaveAttribute('aria-checked', 'true');
      fireEvent.click(len.getByRole('radio', { name: '7d' }));
      expect(len.getByRole('radio', { name: '7d' })).toHaveAttribute('aria-checked', 'true');
      fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Ship it' } });
      fireEvent.click(screen.getByRole('button', { name: 'Create task' }));
      await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/milestones/m1/tasks')).toEqual([{ title: 'Ship it', start: '2026-12-01', end: '2026-12-07' }]));
    } finally {
      vi.useRealTimers();
    }
  });

  it('a milestone start in the past defaults to today', async () => {
    at('2026-12-05');
    try {
      const { fetchMock } = mount(<NewTask slug="acme" milestoneId="m1" />, routes());
      await waitFor(() => expect(grp('Start').getByRole('button', { name: /Dec 5\b/ })).toBeInTheDocument());
      fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Ship it' } });
      fireEvent.click(screen.getByRole('button', { name: 'Create task' }));
      await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/milestones/m1/tasks')).toEqual([{ title: 'Ship it', start: '2026-12-05', end: '2026-12-05' }]));
    } finally {
      vi.useRealTimers();
    }
  });

  it('changing the milestone moves untouched dates, but not dates the user picked', async () => {
    at('2026-11-29');
    try {
      mount(<NewTask slug="acme" milestoneId="m1" />, routes());
      await waitFor(() => expect(grp('Start').getByRole('button', { name: /Dec 1\b/ })).toBeInTheDocument());
      fireEvent.click(screen.getByRole('button', { name: 'Milestone: Beta' }));
      fireEvent.click(screen.getByRole('menuitemradio', { name: 'Launch' }));
      expect(grp('Start').getByRole('button', { name: /Nov 30\b/ })).toBeInTheDocument();
      fireEvent.click(grp('Start').getByRole('button', { name: 'Next day' }));
      fireEvent.click(screen.getByRole('button', { name: 'Milestone: Launch' }));
      fireEvent.click(screen.getByRole('menuitemradio', { name: 'Beta' }));
      expect(grp('Start').getByRole('button', { name: /Dec 1\b/ })).toBeInTheDocument();
      fireEvent.click(grp('Start').getByRole('button', { name: 'Next day' }));
      fireEvent.click(screen.getByRole('button', { name: 'Milestone: Beta' }));
      fireEvent.click(screen.getByRole('menuitemradio', { name: 'Launch' }));
      expect(grp('Start').getByRole('button', { name: /Dec 2\b/ })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('the Length row sits after End and before Priority', () => {
    mount(<NewTask slug="acme" milestoneId="m1" />, routes());
    const keys = [...document.querySelectorAll('.gp-tp__key')].map((k) => k.textContent);
    expect(keys.slice(0, 6)).toEqual(['Milestone', 'Area', 'Start', 'End', 'Length', 'Priority']);
  });
});

describe('Milestone start', () => {
  it('NewMilestone: Start sits above Due; a start after the due shows the engine message and blocks Create', async () => {
    const { fetchMock } = mount(<NewMilestone slug="acme" />, { 'POST /api/projects/acme/milestones': { id: 'mNew' } });
    const keys = [...document.querySelectorAll('.gp-tp__key')].map((k) => k.textContent);
    expect(keys.slice(0, 2)).toEqual(['Start', 'Due']);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Beta' } });
    for (let i = 0; i < 14; i++) fireEvent.click(grp('Start').getByRole('button', { name: 'Next day' }));
    expect(screen.getByText('Start must be before the due date')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create milestone' })).toBeDisabled();
    fireEvent.click(grp('Start').getByRole('button', { name: 'Previous day' }));
    expect(screen.queryByText('Start must be before the due date')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Create milestone' }));
    await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/projects/acme/milestones')).toEqual([{ name: 'Beta', start: addDays(today(), 13), due: addDays(today(), 14) }]));
  });

  it('NewMilestone shows an engine error under the field', async () => {
    mount(<NewMilestone slug="acme" />, { 'POST /api/projects/acme/milestones': Response.json({ error: { code: 'invalid', message: 'Start must be before the due date' } }, { status: 400 }) });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Beta' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create milestone' }));
    expect(await screen.findByText('Start must be before the due date')).toBeInTheDocument();
  });

  it('Milestone popover: Start before Due; start after due shows the message', async () => {
    const { fetchMock } = mount(<NewTask slug="acme" milestoneId="m1" />, { '/api/projects/acme': projectTree(), 'POST /api/projects/acme/milestones': { id: 'm9', name: 'Docs' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Milestone: Beta' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add new…' }));
    const dialog = screen.getByRole('dialog', { name: 'New milestone' });
    const pop = within(dialog);
    expect([...dialog.querySelectorAll('.gp-mp__key')].map((k) => k.textContent)).toEqual(['Name', 'Start', 'Due', 'Colour', 'Status']);
    fireEvent.change(pop.getByRole('textbox', { name: 'Milestone name' }), { target: { value: 'Docs' } });
    const lastDue = addDays('2026-12-01', 14) < addDays(today(), 1) ? addDays(today(), 1) : addDays('2026-12-01', 14);
    const start = within(pop.getByRole('group', { name: 'Milestone start' }));
    const steps = Math.round((Date.parse(lastDue) - Date.parse(afterLast(lastDue))) / 86_400_000);
    for (let i = 0; i < steps; i++) fireEvent.click(start.getByRole('button', { name: 'Next day' }));
    expect(pop.getByText('Start must be before the due date')).toBeInTheDocument();
    fireEvent.click(start.getByRole('button', { name: 'Previous day' }));
    expect(pop.queryByText('Start must be before the due date')).toBeNull();
    fireEvent.click(pop.getByRole('button', { name: 'Create milestone' }));
    await waitFor(() => expect(bodies(fetchMock, 'POST', '/api/projects/acme/milestones')[0]).toMatchObject({ name: 'Docs', start: addDays(lastDue, -1), due: lastDue }));
  });
});

describe('markdown', () => {
  it('round-trips bold, italic, links and lists', () => {
    const md = 'Intro **bold** and *it* with [a link](https://x.io)\n- one\n- two\nend';
    const el = document.createElement('div');
    el.innerHTML = mdToHtml(md);
    expect(el.querySelectorAll('li')).toHaveLength(2);
    expect(el.querySelector('strong')?.textContent).toBe('bold');
    expect(el.querySelector('a')?.getAttribute('href')).toBe('https://x.io');
    expect(htmlToMd(el)).toBe(md);
  });

  it('escapes HTML and refuses script links', () => {
    const el = document.createElement('div');
    el.innerHTML = mdToHtml('<b>x</b> [bad](javascript:alert(1))');
    expect(el.querySelector('b')).toBeNull();
    expect(el.querySelector('a')).toBeNull();
  });

  it('reads Chrome-style div lines', () => {
    const el = document.createElement('div');
    el.innerHTML = 'one<div>two</div><div><br></div><div>three</div>';
    expect(htmlToMd(el)).toBe('one\ntwo\n\nthree');
  });
});
