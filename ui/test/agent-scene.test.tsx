import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CHOICES } from '../src/screens/intro/finish';
import type { SceneCtx } from '../src/screens/intro/Intro';
import { agentPrompt, AgentScene, CLIENT_COLOURS, paint, resetIntroTokens } from '../src/screens/intro/scenes/AgentScene';
import { mockFetch } from './setup';

const snippets = (token: string) => ({
  claudeCode: `claude mcp add --transport http gameplan http://127.0.0.1:4747/mcp --header "Authorization: Bearer ${token}"`,
  codex: `# ~/.codex/config.toml\n[mcp_servers.gameplan]\nurl = "http://127.0.0.1:4747/mcp"\nhttp_headers = { Authorization = "Bearer ${token}" }`,
  cursor: `{ "token": "${token}" }`,
  geminiCli: `gemini mcp add --transport http --header "Authorization: Bearer ${token}" gameplan http://127.0.0.1:4747/mcp`,
  claudeDesktop: '',
  chatgpt: '',
  other: '',
});

const LATER = '2999-01-01T00:00:00.000Z';
const EARLIER = '2000-01-01T00:00:00.000Z';

interface World {
  agents: unknown[];
  tokens: unknown[];
  updates: unknown[];
  created: string[];
  decided: unknown[];
  calls: string[];
}

function setup(over: { active?: boolean; demoExists?: boolean; clipboard?: 'ok' | 'fail' } = {}) {
  const w: World = { agents: [], tokens: [], updates: [], created: [], decided: [], calls: [] };
  const writeText = over.clipboard === 'fail' ? vi.fn().mockRejectedValue(new Error('denied')) : vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  const hit = <T,>(name: string, v: () => T) => () => (w.calls.push(name), v());
  mockFetch({
    '/api/mcp/connect': { endpoint: 'http://127.0.0.1:4747/mcp', token: 'legacy-secret-token', snippets: snippets('legacy-secret-token') },
    '/api/agents': hit('agents', () => w.agents),
    '/api/agents/tokens': hit('tokens', () => w.tokens),
    '/api/updates': hit('updates', () => w.updates),
    '/api/tasks/tk1': { id: 'tk1', title: 'Write show notes', status: 'review', end: '2026-12-18', milestoneColor: '#A780E6', project: { name: 'Launch a podcast' }, milestone: { name: 'Record the pilot' } },
    'POST /api/agents/tokens': (r: { body: { label: string } }) => {
      w.created.push(r.body.label);
      return { id: 'tok1', label: r.body.label, endpoint: 'e', token: 'fresh-app-token', snippets: snippets('fresh-app-token') };
    },
    'POST /api/agents/tokens/tok1/decide': (r: { body: unknown }) => (w.decided.push(r.body), {}),
  });
  const ctx = (active: boolean): SceneCtx => ({
    active,
    reduced: false,
    signal: new AbortController().signal,
    choices: DEFAULT_CHOICES,
    setChoices: () => {},
    onboarding: { showIntro: true, demoExists: over.demoExists ?? true, demoSlug: 'launch-a-podcast', getStarted: { visible: false, items: [] } },
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={qc}>
      <AgentScene ctx={ctx(over.active ?? true)} />
    </QueryClientProvider>,
  );
  const leave = () =>
    view.rerender(
      <QueryClientProvider client={qc}>
        <AgentScene ctx={ctx(false)} />
      </QueryClientProvider>,
    );
  return { w, writeText, leave };
}

const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  resetIntroTokens();
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('connect an agent', () => {
  it('prompts', () => {
    expect(agentPrompt(true)).toBe('Add a task "Write show notes" to Launch a podcast, due Friday, in Record the pilot.');
    expect(agentPrompt(false)).toBe('List my Gameplan projects.');
    expect(Object.keys(CLIENT_COLOURS)).toEqual(['Claude Code', 'Codex', 'Gemini CLI', 'Cursor']);
  });

  it('colours the command, flags, address and quoted text', () => {
    const { container } = render(<pre>{paint('claude mcp add --transport http gameplan http://127.0.0.1:4747/mcp --header "A: B"')}</pre>);
    expect(container.querySelector('.intro-term__c')).toHaveTextContent('claude');
    expect([...container.querySelectorAll('.intro-term__f')].map((e) => e.textContent)).toEqual(['--transport', '--header']);
    expect(container.querySelector('.intro-term__u')).toHaveTextContent('http://127.0.0.1:4747/mcp');
    expect(container.querySelector('.intro-term__q')).toHaveTextContent('"A: B"');
    expect(container).toHaveTextContent('claude mcp add --transport http gameplan http://127.0.0.1:4747/mcp --header "A: B"');
  });

  it('hides the token until Copy makes one for the chosen app', async () => {
    const { w, writeText } = setup();
    const term = await waitFor(() => {
      const el = document.querySelector('.intro-term pre')!;
      expect(el.textContent).toContain('claude mcp add');
      return el;
    });
    expect(term.textContent).not.toContain('legacy-secret-token');
    expect(w.created).toEqual([]);
    fireEvent.click(screen.getAllByRole('button', { name: 'Copy' })[0]!);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(snippets('fresh-app-token').claudeCode));
    expect(w.created).toEqual(['Claude Code']);
    expect(term.textContent).toContain('fresh-app-token');
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Copied' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    expect(w.created).toEqual(['Claude Code']);
  });

  it('copies the prompt; a blocked clipboard selects the text instead', async () => {
    const { writeText } = setup({ clipboard: 'fail' });
    fireEvent.click(screen.getAllByRole('button', { name: 'Copy' })[1]!);
    expect(await screen.findByRole('button', { name: 'Press ⌘C' })).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(agentPrompt(true));
    expect(window.getSelection()?.toString()).toContain('Write show notes');
  });

  it('without the demo it asks for a list', () => {
    setup({ demoExists: false });
    expect(screen.getByText('List my Gameplan projects.')).toBeInTheDocument();
  });

  it('waits, offers Allow, then shows the app as connected with its change', async () => {
    const { w } = setup();
    expect(await screen.findByText('Waiting for Claude Code')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Codex' }));
    expect(screen.getByText('Waiting for Codex')).toBeInTheDocument();
    expect(screen.getByText('Add to your Codex config')).toBeInTheDocument();

    w.agents = [{ name: 'claude-code', firstSeen: EARLIER, lastSeen: EARLIER, calls: 4 }];
    w.tokens = [{ id: 'tok1', names: [{ name: 'claude-code', norm: 'claude-code', status: 'pending', firstSeen: LATER }] }];
    await tick(2100);
    expect(await screen.findByText('claude-code wants to connect')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
    await waitFor(() => expect(w.decided).toEqual([{ norm: 'claude-code', status: 'allowed' }]));

    w.tokens = [{ id: 'tok1', names: [{ name: 'claude-code', norm: 'claude-code', status: 'allowed', firstSeen: LATER }] }];
    w.agents = [{ name: 'claude-code', firstSeen: EARLIER, lastSeen: LATER, calls: 5 }];
    w.updates = [{ id: 'ev1', entity: 'task', entityId: 'tk1', kind: 'created', label: 'Write show notes', actor: 'ai:claude-code', project: { slug: 'launch-a-podcast', name: 'Launch a podcast', color: null } }];
    await tick(2100);
    expect(await screen.findByText('claude-code connected')).toBeInTheDocument();
    expect(await screen.findByText('1 change to review')).toBeInTheDocument();
    expect(await screen.findByText('Write show notes')).toBeInTheDocument();
    expect(await screen.findByText(/^Launch a podcast · Record the pilot · due /)).toBeInTheDocument();
    expect(screen.getByText('Review')).toBeInTheDocument();
  });

  it('an app seen before the scene opened is not counted as connected', async () => {
    const { w } = setup();
    w.agents = [{ name: 'Codex', firstSeen: EARLIER, lastSeen: EARLIER, calls: 9 }];
    await tick(2100);
    expect(screen.getByText('Waiting for Claude Code')).toBeInTheDocument();
  });

  it('stops asking once the scene is left', async () => {
    const { w, leave } = setup();
    await tick(2100);
    expect(w.calls.filter((c) => c === 'agents').length).toBeGreaterThan(0);
    leave();
    await tick(100);
    const n = w.calls.length;
    await tick(6500);
    expect(w.calls.length).toBe(n);
  });
});
