import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { describe, expect, it } from 'vitest';
import { ProjectSettings } from '../src/screens/project/ProjectSettings';
import { AUTO_ORDER, PALETTE_GRID } from '../src/lib/palette';
import { tree } from './fixtures/projects';
import { Toaster } from '../src/ui/Toaster';
import { mockFetch } from './setup';

type Tree = Omit<typeof tree, 'milestones'> & { milestones: unknown[] };
const milestone = (id: string, name: string, color: string, due: string | null, tasks: number, status = 'active') => ({
  id,
  projectId: 'p1',
  name,
  due,
  status,
  color,
  tasks: Array.from({ length: tasks }, (_, i) => ({ id: `${id}-t${i}` })),
});
const withProject = (over: Record<string, unknown>) => ({ ...tree, project: { ...tree.project, ...over } }) as unknown as Tree;
const withMilestones: Tree = { ...tree, milestones: [milestone('m1', 'Beta', '#6E7CF5', '2026-12-04', 2), milestone('m2', 'Launch', '#123456', null, 1)] };

function mount(data: Tree = tree, archivedMilestones: unknown[] = []) {
  const fn = mockFetch({
    '/api/projects/alpha': data,
    'PATCH /api/projects/alpha': data.project,
    'PATCH /api/milestones/m1': { id: 'm1' },
    '/api/projects/alpha/archived-milestones': archivedMilestones,
    'POST /api/archive': { ok: true },
    'POST /api/restore': { ok: true },
  });
  const { hook } = memoryLocation({ path: '/p/alpha/settings' });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <Router hook={hook}>
        <ProjectSettings slug="alpha" />
      </Router>
    </QueryClientProvider>,
  );
  return fn;
}

const patchBody = (fn: ReturnType<typeof mockFetch>, path = '/api/projects/alpha') => {
  const call = fn.mock.calls.find(([u, i]) => String(u) === path && (i as RequestInit | undefined)?.method === 'PATCH');
  return call ? JSON.parse(String((call[1] as RequestInit).body)) : undefined;
};

describe('ProjectSettings design', () => {
  it('header is a breadcrumb linking back to the project', async () => {
    mount();
    const crumb = await screen.findByRole('link', { name: 'Alpha' });
    expect(crumb).toHaveAttribute('href', '/p/alpha/timeline');
    const h1 = crumb.closest('h1') as HTMLElement;
    expect(within(h1).getByText('Settings')).toBeInTheDocument();
  });

  it('puts General and Milestones left; Areas and Danger zone right; no colour, labels or vault note', async () => {
    mount();
    await screen.findByRole('link', { name: 'Alpha' });
    const cols = document.querySelectorAll('.ps-col');
    expect(cols).toHaveLength(2);
    for (const name of ['General', 'Milestones']) expect(within(cols[0] as HTMLElement).getByRole('region', { name })).toBeInTheDocument();
    for (const name of ['Areas', 'Danger zone']) expect(within(cols[1] as HTMLElement).getByRole('region', { name })).toBeInTheDocument();
    for (const name of ['New tasks', 'Labels', 'Links', 'Archive']) expect(screen.queryByRole('region', { name })).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: 'Colour' })).toBeNull();
    expect(screen.queryByText('Vault note')).toBeNull();
    expect(screen.queryByText('GitHub')).toBeNull();
  });

  it('keeps the new-task defaults in General', async () => {
    mount();
    const general = await screen.findByRole('region', { name: 'General' });
    expect(within(general).getByRole('radiogroup', { name: 'Priority' })).toBeInTheDocument();
    expect(within(general).getByRole('radiogroup', { name: 'Done by' })).toBeInTheDocument();
  });

  it('has no status row: no Pause, Resume, Done or Dropped', async () => {
    mount();
    await screen.findByRole('region', { name: 'General' });
    expect(screen.queryByRole('button', { name: /Pause|Resume/ })).toBeNull();
    expect(screen.queryByRole('radio', { name: 'Done' })).toBeNull();
    expect(screen.queryByText('Dropped')).toBeNull();
  });

  it('Repository is one field showing the GitHub value and saving owner/repo as github', async () => {
    const fn = mount(withProject({ github: 'acme/old', repo: '~/code/old' }));
    const user = userEvent.setup();
    const input = await screen.findByRole('textbox', { name: 'Repository' });
    expect(input).toHaveValue('acme/old');
    await user.clear(input);
    await user.type(input, 'acme/new');
    await user.tab();
    await waitFor(() => expect(patchBody(fn)).toEqual({ github: 'acme/new' }));
  });

  it('Repository saves a non-GitHub address as repo and clears github', async () => {
    const fn = mount(withProject({ github: 'acme/old' }));
    const user = userEvent.setup();
    const input = await screen.findByRole('textbox', { name: 'Repository' });
    await user.clear(input);
    await user.type(input, 'https://gitlab.com/acme/new');
    await user.tab();
    await waitFor(() => expect(patchBody(fn)).toEqual({ repo: 'https://gitlab.com/acme/new', github: null }));
  });

  it('lists milestones with name, start and due fields', async () => {
    mount(withMilestones);
    const panel = await screen.findByRole('region', { name: 'Milestones' });
    expect(within(panel).getByRole('textbox', { name: 'Name of Beta' })).toHaveValue('Beta');
    expect(within(panel).getByRole('group', { name: 'Due of Beta' })).toHaveTextContent('Dec 4');
    expect(panel.querySelectorAll('.ps-ms__item')).toHaveLength(2);
    expect(within(panel).queryByText('No date')).toBeNull();
  });

  it('with no milestones shows only Add milestone', async () => {
    mount();
    const panel = await screen.findByRole('region', { name: 'Milestones' });
    expect(within(panel).getByRole('button', { name: 'Add milestone' })).toBeInTheDocument();
    expect(panel.querySelector('.ps-ms__head')).toBeNull();
  });

  it('changes a milestone colour from the palette popover', async () => {
    const fn = mount(withMilestones);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Colour of Beta' }));
    const pop = screen.getByRole('dialog', { name: 'Colour of Beta' });
    expect(within(pop).getByText('Milestone colour')).toBeInTheDocument();
    expect(within(pop).getAllByRole('radio')).toHaveLength(40);
    await user.click(within(pop).getByRole('radio', { name: 'Teal' }));
    await waitFor(() => expect(patchBody(fn, '/api/milestones/m1')).toEqual({ color: PALETTE_GRID[1]![6]!.hex }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Colour of Beta' })).toBeNull());
  });

  it('shows a colour outside the palette as the selected swatch', async () => {
    mount(withMilestones);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Colour of Launch' }));
    const pop = screen.getByRole('dialog', { name: 'Colour of Launch' });
    const checked = within(pop).getAllByRole('radio').filter((r) => r.getAttribute('aria-checked') === 'true');
    expect(checked).toHaveLength(1);
    expect(checked[0]).toHaveAttribute('aria-label', 'Current colour');
  });

  it('Escape closes the colour popover without saving', async () => {
    const fn = mount(withMilestones);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Colour of Beta' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Colour of Beta' })).toBeNull();
    expect(patchBody(fn, '/api/milestones/m1')).toBeUndefined();
  });

  it('changes an area colour, sending the full areas list', async () => {
    const fn = mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Colour of Backend' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Colour of Backend' })).getByRole('radio', { name: 'Orange' }));
    await waitFor(() => expect(patchBody(fn)).toBeDefined());
    expect(patchBody(fn)).toEqual({
      areas: [
        { id: 'a1', name: 'Frontend', color: null },
        { id: 'a2', name: 'Backend', color: PALETTE_GRID[1]![1]!.hex },
      ],
    });
  });

  it('calls the priority default Priority', async () => {
    mount();
    expect(await screen.findByRole('radiogroup', { name: 'Priority' })).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Default priority' })).toBeNull();
  });

  it('area rows show the task count and a drag handle; no up/down arrows', async () => {
    mount();
    expect(await screen.findByText('2 tasks')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reorder Frontend' })).toHaveAttribute('draggable', 'true');
    expect(screen.queryByRole('button', { name: /Move Frontend/ })).toBeNull();
  });

  it('reorders areas with the arrow keys on the handle', async () => {
    const fn = mount();
    const handle = await screen.findByRole('button', { name: 'Reorder Frontend' });
    fireEvent.keyDown(handle, { key: 'ArrowDown' });
    await waitFor(() => expect(patchBody(fn)).toBeDefined());
    expect(patchBody(fn).areas.map((a: { name: string }) => a.name)).toEqual(['Backend', 'Frontend']);
  });

  it('reorders areas by dropping the handle on another row', async () => {
    const fn = mount();
    const handle = await screen.findByRole('button', { name: 'Reorder Frontend' });
    const target = screen.getByRole('textbox', { name: 'Area Backend' }).closest('.ps-area') as HTMLElement;
    fireEvent.dragStart(handle, { dataTransfer: { setDragImage: () => undefined, effectAllowed: '' } });
    fireEvent.dragOver(target, { dataTransfer: {} });
    fireEvent.drop(target, { dataTransfer: {} });
    await waitFor(() => expect(patchBody(fn)).toBeDefined());
    expect(patchBody(fn).areas.map((a: { name: string }) => a.name)).toEqual(['Backend', 'Frontend']);
  });

  it('Add area opens a field and adds the area on Enter', async () => {
    const fn = mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add area' }));
    await user.type(screen.getByRole('textbox', { name: 'New area' }), 'Docs{Enter}');
    await waitFor(() => expect(patchBody(fn)).toBeDefined());
    expect(patchBody(fn).areas.map((a: { name: string }) => a.name)).toEqual(['Frontend', 'Backend', 'Docs']);
    expect(patchBody(fn).areas[2].color).toBe(AUTO_ORDER[0]!.hex);
  });

  it('Archive sits in the Danger zone and asks before archiving', async () => {
    mount();
    const zone = await screen.findByRole('region', { name: 'Danger zone' });
    const btn = within(zone).getByRole('button', { name: 'Archive' });
    expect(btn).toHaveTextContent('Archive');
    await userEvent.click(btn);
    expect(screen.getByRole('dialog', { name: 'Archive Alpha?' })).toBeInTheDocument();
  });
});

describe('Archiving milestones in settings', () => {
  const postBody = (fn: ReturnType<typeof mockFetch>, path: string) => {
    const call = fn.mock.calls.find(([u, i]) => String(u) === path && i?.method === 'POST');
    return call ? JSON.parse(String(call[1]!.body)) : undefined;
  };

  it('a row archives its milestone and Undo restores it', async () => {
    const fn = mount(withMilestones);
    render(<Toaster />);
    await userEvent.click(await screen.findByRole('button', { name: 'Archive Beta' }));
    await waitFor(() => expect(postBody(fn, '/api/archive')).toEqual({ entity: 'milestone', id: 'm1' }));
    expect(await screen.findByText('Milestone archived')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(postBody(fn, '/api/restore')).toEqual({ entity: 'milestone', id: 'm1' }));
  });

  it('Archived is hidden when nothing is archived', async () => {
    const fn = mount(withMilestones);
    await screen.findByRole('button', { name: 'Archive Beta' });
    await waitFor(() => expect(fn.mock.calls.some(([u]) => String(u).endsWith('/archived-milestones'))).toBe(true));
    expect(screen.queryByRole('button', { name: /^Archived/ })).toBeNull();
  });

  it('Archived starts collapsed, opens, and unarchives a milestone', async () => {
    const fn = mount(withMilestones, [{ id: 'm9', name: 'Old plan', color: null }]);
    const toggle = await screen.findByRole('button', { name: /^Archived/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Old plan')).toBeNull();
    await userEvent.click(toggle);
    expect(screen.getByText('Old plan')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Unarchive Old plan' }));
    await waitFor(() => expect(postBody(fn, '/api/restore')).toEqual({ entity: 'milestone', id: 'm9' }));
  });

  it('an archived project offers no milestone archiving', async () => {
    mount({ ...withMilestones, project: { ...tree.project, archivedAt: '2026-11-10T09:00:00.000Z' } } as unknown as Tree, [{ id: 'm9', name: 'Old plan', color: null }]);
    await screen.findByRole('textbox', { name: 'Name of Beta' });
    expect(screen.queryByRole('button', { name: 'Archive Beta' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Archived/ })).toBeNull();
  });
});
