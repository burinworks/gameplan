import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, setTransport } from '../src/api/client';
import type { ProjectTree } from '../src/api/types';
import { Intro } from '../src/screens/intro/Intro';
import { nav } from '../src/screens/intro/finish';
import { SCENES } from '../src/screens/intro/scenes';
import { play } from '../src/screens/intro/story/cursor';
import { createStory, STORY_TASKS } from '../src/screens/intro/story/storyApi';
import { settingsFixture } from './fixtures/settings';
import { mockFetch } from './setup';

afterEach(() => {
  setTransport(null);
  vi.restoreAllMocks();
});

describe('story transport', () => {
  it('answers its own paths and lets the rest through', async () => {
    const fetch = mockFetch({ '/api/mcp/connect': { endpoint: 'e', token: 't', snippets: {} }, '/api/settings': settingsFixture });
    const story = createStory();
    story.reset('empty');
    setTransport(story.transport);
    expect(await api('GET', '/api/mcp/connect')).toMatchObject({ endpoint: 'e' });
    expect(await api('GET', '/api/settings')).toMatchObject({ week_start: settingsFixture.week_start });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(await api('GET', '/api/projects?status=active')).toEqual([]);
    expect(await api('GET', '/api/inbox')).toEqual({ count: 0, items: [] });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('owns the project it builds', async () => {
    const fetch = mockFetch({});
    const story = createStory();
    story.reset('empty');
    setTransport(story.transport);
    const changes = vi.fn();
    story.onChange(changes);
    const p = await api<{ slug: string }>('POST', '/api/projects', { name: 'Launch a podcast' });
    expect(p.slug).toBe('launch-a-podcast');
    expect((await api<ProjectTree>('GET', `/api/projects/${p.slug}`)).milestones).toEqual([]);
    const m = await api<{ id: string }>('POST', `/api/projects/${p.slug}/milestones`, { name: 'Record the pilot', due: '2030-01-01' });
    await api('POST', `/api/milestones/${m.id}/tasks`, { title: 'Book a guest', start: '2030-01-01', end: '2030-01-02' });
    const tree = await api<ProjectTree>('GET', `/api/projects/${p.slug}`);
    expect(tree.milestones[0]).toMatchObject({ name: 'Record the pilot', status: 'active', tasksTotal: 1 });
    expect(tree.milestones[0]!.tasks[0]).toMatchObject({ title: 'Book a guest', start: story.today, health: 'on_track' });
    expect((await api<{ slug: string }[]>('GET', '/api/projects'))[0]).toMatchObject({ slug: 'launch-a-podcast', demo: false });
    await expect(api('GET', '/api/projects/nope')).rejects.toMatchObject({ code: 'not_found' });
    await expect(api('PATCH', `/api/tasks/${tree.milestones[0]!.tasks[0]!.id}`, { title: 'x' })).rejects.toMatchObject({ code: 'not_found' });
    expect(changes).toHaveBeenCalledTimes(3);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('stages replay from a known state', async () => {
    mockFetch({});
    const story = createStory();
    setTransport(story.transport);
    story.reset('tasks');
    const tree = await api<ProjectTree>('GET', '/api/projects/launch-a-podcast');
    expect(tree.milestones[0]!.tasks.map((t) => t.title)).toEqual(STORY_TASKS.map((t) => t.title));
    story.reset('captured');
    expect((await api<{ count: number }>('GET', '/api/inbox')).count).toBe(1);
    story.reset('project');
    expect((await api<ProjectTree>('GET', '/api/projects/launch-a-podcast')).milestones).toEqual([]);
  });

  it('live mode passes everything', async () => {
    const fetch = mockFetch({ '/api/projects': [{ slug: 'real' }], '/api/home': {} });
    const story = createStory();
    story.mode = 'live';
    setTransport(story.transport);
    expect(await api('GET', '/api/projects')).toEqual([{ slug: 'real' }]);
    await api('GET', '/api/home');
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe('cursor', () => {
  function Form({ onSend }: { onSend: (v: string) => void }) {
    const [v, setV] = useState('');
    return (
      <div>
        <input aria-label="Name" value={v} onChange={(e) => setV(e.target.value)} />
        <button type="button" disabled={!v} onClick={() => onSend(v)}>
          Send
        </button>
      </div>
    );
  }

  it('types like a person and clicks what it points at', async () => {
    const sent = vi.fn();
    const { container } = render(<Form onSend={sent} />);
    const inputs = vi.fn();
    container.addEventListener('input', inputs);
    const done = await play([{ type: 'input', text: 'Abc', cps: 200 }, { click: 'button >> Send' }], container, new AbortController().signal, { moveMs: 1 });
    expect(done).toBe(true);
    expect(inputs).toHaveBeenCalledTimes(3);
    expect(sent).toHaveBeenCalledWith('Abc');
  });

  it('stops when the scene is left', async () => {
    const { container } = render(<Form onSend={() => {}} />);
    const inputs = vi.fn();
    container.addEventListener('input', inputs);
    const stop = new AbortController();
    const run = play([{ type: 'input', text: 'Abcdef', cps: 20 }], container, stop.signal, { moveMs: 1 });
    await new Promise((r) => setTimeout(r, 60));
    stop.abort();
    expect(await run).toBe(false);
    const n = inputs.mock.calls.length;
    expect(n).toBeLessThan(6);
    await new Promise((r) => setTimeout(r, 120));
    expect(inputs).toHaveBeenCalledTimes(n);
    expect(container.querySelector('.intro-cursor')).toBeNull();
  });
});

describe('story scenes with reduced motion', () => {
  function open(step: number) {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduced-motion') }));
    vi.spyOn(nav, 'leave').mockImplementation(() => {});
    mockFetch({
      '/api/settings': settingsFixture,
      '/api/onboarding': { showIntro: true, demoExists: true, demoSlug: 'launch-a-podcast', getStarted: { visible: false, items: [] } },
      '/api/badge': { inbox: 0, overdue: 0, review: 0 },
    });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Intro scenes={SCENES} />
      </QueryClientProvider>,
    );
    screen.getByRole('button', { name: `Step ${step}` }).click();
  }

  it('scene 2 shows the new project with no tasks and no cursor', async () => {
    open(2);
    expect(await screen.findByRole('heading', { level: 1, name: 'Create a project' })).toBeInTheDocument();
    const project = await screen.findByRole('region', { name: 'Project' });
    expect(await within(project).findByText('Launch a podcast')).toBeInTheDocument();
    expect(await within(project).findByText('No tasks yet')).toBeInTheDocument();
    expect(document.querySelector('.intro-cursor')).toBeNull();
  });

  it('scene 4 shows four tasks under Record the pilot', async () => {
    open(4);
    const project = await screen.findByRole('region', { name: 'Project' });
    await waitFor(() => expect(within(project).getAllByText('Record the pilot').length).toBeGreaterThan(0));
    for (const t of STORY_TASKS) await waitFor(() => expect(within(project).getAllByText(t.title).length).toBeGreaterThan(0));
    expect(document.querySelector('.intro-cursor')).toBeNull();
  });

  it('scene 5 ends with one Inbox item', async () => {
    open(5);
    const sidebar = await screen.findByRole('navigation', { name: 'Main' });
    await waitFor(() => expect(within(sidebar).getByText('Inbox').closest('a')).toHaveTextContent('Inbox1'));
  });
});

describe('story ownership', () => {
  it('a scene that is fading out never takes the data back from the next one', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduced-motion') }));
    vi.spyOn(nav, 'leave').mockImplementation(() => {});
    const fetch = mockFetch({
      '/api/settings': settingsFixture,
      '/api/onboarding': { showIntro: true, demoExists: true, demoSlug: 'launch-a-podcast', getStarted: { visible: false, items: [] } },
      '/api/badge': { inbox: 0, overdue: 0, review: 0 },
    });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Intro scenes={SCENES} />
      </QueryClientProvider>,
    );
    screen.getByRole('button', { name: 'Step 4' }).click();
    await screen.findByRole('region', { name: 'Project' });
    screen.getByRole('button', { name: 'Step 5' }).click();
    await waitFor(() => expect(document.querySelectorAll('.intro-stage')).toHaveLength(1), { timeout: 2000 });
    expect(await api<{ count: number }>('GET', '/api/inbox')).toEqual(expect.objectContaining({ count: 1 }));
    await api('POST', '/api/inbox', { text: 'stays in the story' });
    const real = fetch.mock.calls.map(([u, i]) => `${(i as RequestInit | undefined)?.method ?? 'GET'} ${String(u)}`);
    expect(real.filter((c) => c.includes('/api/inbox') || c.includes('/api/projects') || c.includes('/api/home'))).toEqual([]);
  });
});
