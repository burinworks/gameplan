import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { finishIntro, flushIntroPending, nav, PENDING_KEY, DEFAULT_CHOICES } from '../src/screens/intro/finish';
import { Intro, type Scene, type SceneCtx } from '../src/screens/intro/Intro';
import { native } from '../src/shell/native';
import { settingsFixture } from './fixtures/settings';
import { mockFetch } from './setup';

const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const seen: SceneCtx[] = [];

const stubs: Scene[] = Array.from({ length: 8 }, (_, i) => ({
  id: `s${i + 1}`,
  headline: i === 0 ? null : `Scene ${i + 1}`,
  render: (ctx) => {
    seen[i] = ctx;
    return <p>body {i + 1}</p>;
  },
}));

function setup(opts: { reduced?: boolean; demoSlug?: string | null; patch?: () => unknown } = {}) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: !!opts.reduced && q.includes('reduced-motion') }));
  const patches: unknown[] = [];
  const fetch = mockFetch({
    '/api/settings': settingsFixture,
    '/api/onboarding': { showIntro: true, demoExists: opts.demoSlug !== null, demoSlug: opts.demoSlug === undefined ? 'launch-a-podcast' : opts.demoSlug, getStarted: { visible: false, items: [] } },
    'PATCH /api/settings': (r: { body: unknown }) => {
      patches.push(r.body);
      return opts.patch ? opts.patch() : settingsFixture;
    },
  });
  const finished = vi.spyOn(native, 'finishIntro').mockResolvedValue();
  const left = vi.spyOn(nav, 'leave').mockImplementation(() => {});
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Intro scenes={stubs} />
    </QueryClientProvider>,
  );
  return { patches, finished, left, fetch };
}

const key = (k: string) => fireEvent.keyDown(window, { key: k });
const showing = (n: number) => expect(screen.getByText(`body ${n}`).closest('section')).toHaveAttribute('data-state', 'open');

beforeEach(() => {
  seen.length = 0;
  localStorage.clear();
});
afterEach(() => vi.restoreAllMocks());

describe('intro controls', () => {
  it('keys and buttons move between scenes', async () => {
    setup();
    showing(1);
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    key('Enter');
    showing(2);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Scene 2');
    key('ArrowRight');
    showing(3);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    showing(4);
    key('ArrowLeft');
    showing(3);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    showing(2);
    fireEvent.click(screen.getByRole('button', { name: 'Step 8' }));
    showing(8);
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
  });

  it('has eight dots that jump to a scene', () => {
    setup();
    expect(screen.getAllByRole('button', { name: /^Step \d$/ })).toHaveLength(8);
    fireEvent.click(screen.getByRole('button', { name: 'Step 5' }));
    showing(5);
    expect(screen.getByRole('button', { name: 'Step 5' })).toHaveAttribute('aria-current', 'step');
  });

  it('typing in a field does not move the intro', () => {
    setup();
    const input = document.createElement('input');
    document.body.appendChild(input);
    fireEvent.keyDown(input, { key: 'ArrowRight' });
    fireEvent.keyDown(input, { key: 'Enter' });
    showing(1);
    input.remove();
  });

  it('leaving a scene aborts it, coming back gives a fresh signal', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Step 3' }));
    const first = seen[2]!.signal;
    expect(first.aborted).toBe(false);
    key('ArrowRight');
    expect(first.aborted).toBe(true);
    key('ArrowLeft');
    expect(seen[2]!.signal).not.toBe(first);
    expect(seen[2]!.signal.aborted).toBe(false);
  });

  it('tells scenes about reduced motion', () => {
    setup({ reduced: true });
    expect(seen[0]!.reduced).toBe(true);
  });
});

describe('intro finish', () => {
  it('Skip saves the choices once and opens the demo timeline', async () => {
    const t = setup();
    await waitFor(() => expect(seen[0]!.onboarding?.demoSlug).toBe('launch-a-podcast'));
    await waitFor(() => expect(seen[0]!.choices.week_start).toBe(settingsFixture.week_start));
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    key('Escape');
    await waitFor(() => expect(t.finished).toHaveBeenCalledWith('/p/launch-a-podcast/timeline'), { timeout: 2000 });
    expect(t.patches).toHaveLength(1);
    expect(t.patches[0]).toMatchObject({ accent: settingsFixture.accent, appearance: settingsFixture.appearance, open_at_login: true, menu_bar_icon: true, time_zone: ZONE, week_start: settingsFixture.week_start });
    expect((t.patches[0] as { onboarded_at: string }).onboarded_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(t.left).toHaveBeenCalledWith('/p/launch-a-podcast/timeline');
  });

  it('Esc with no demo opens Home', async () => {
    const t = setup({ demoSlug: null });
    await waitFor(() => expect(seen[0]!.onboarding?.demoExists).toBe(false));
    key('Escape');
    await waitFor(() => expect(t.finished).toHaveBeenCalledWith('/'), { timeout: 2000 });
  });

  it('a failed save still opens the app and is sent again later', async () => {
    const finished = vi.spyOn(native, 'finishIntro').mockResolvedValue();
    vi.spyOn(nav, 'leave').mockImplementation(() => {});
    let fail = true;
    const sent: unknown[] = [];
    mockFetch({
      'PATCH /api/settings': (r: { body: unknown }) => {
        if (fail) return Response.json({ error: { code: 'internal', message: 'restarting' } }, { status: 503 });
        sent.push(r.body);
        return settingsFixture;
      },
    });
    await act(() => finishIntro({ ...DEFAULT_CHOICES, accent: '#2E9E58' }, 'launch-a-podcast'));
    expect(finished).toHaveBeenCalledWith('/p/launch-a-podcast/timeline');
    expect(JSON.parse(localStorage.getItem(PENDING_KEY)!)).toMatchObject({ accent: '#2E9E58' });
    await flushIntroPending();
    expect(localStorage.getItem(PENDING_KEY)).not.toBeNull();
    fail = false;
    await flushIntroPending();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ accent: '#2E9E58' });
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
    await flushIntroPending();
    expect(sent).toHaveLength(1);
  });

  it('showing the intro again does not restart onboarding', async () => {
    vi.spyOn(native, 'finishIntro').mockResolvedValue();
    vi.spyOn(nav, 'leave').mockImplementation(() => {});
    const sent: Record<string, unknown>[] = [];
    mockFetch({ 'PATCH /api/settings': (r: { body: Record<string, unknown> }) => (sent.push(r.body), settingsFixture) });
    await finishIntro(DEFAULT_CHOICES, null, { firstRun: false });
    expect(sent[0]).not.toHaveProperty('onboarded_at');
  });
});
