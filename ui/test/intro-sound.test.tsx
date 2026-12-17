import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Intro, type Scene } from '../src/screens/intro/Intro';
import { introSound } from '../src/screens/intro/sound';
import { play } from '../src/screens/intro/story/cursor';
import { settingsFixture } from './fixtures/settings';
import { mockFetch } from './setup';

const made: FakeContext[] = [];

function node() {
  const param = () => ({ value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() });
  return { connect: vi.fn(), start: vi.fn(), stop: vi.fn(), gain: param(), frequency: param(), detune: param(), Q: param(), type: '', buffer: null };
}

class FakeContext {
  state = 'running';
  currentTime = 0;
  sampleRate = 100;
  destination = {};
  oscillators = 0;
  sources = 0;
  closed = false;
  master: ReturnType<typeof node> | null = null;
  constructor() {
    made.push(this);
  }
  createGain() {
    const g = node();
    this.master ??= g;
    return g;
  }
  createDynamicsCompressor = node;
  createConvolver = node;
  createBiquadFilter = node;
  createBuffer(_c: number, len: number) {
    return { getChannelData: () => new Float32Array(len) };
  }
  createOscillator() {
    this.oscillators++;
    return node();
  }
  createBufferSource() {
    this.sources++;
    return node();
  }
  resume = vi.fn(async () => {
    this.state = 'running';
  });
  close = vi.fn(async () => {
    this.closed = true;
  });
}

const stubs: Scene[] = ['a', 'b', 'c'].map((id, i) => ({ id, headline: i === 0 ? null : `Scene ${id}`, render: () => <p>body {id}</p> }));

function mountIntro() {
  mockFetch({ '/api/settings': settingsFixture, '/api/onboarding': { showIntro: true, demoExists: true, demoSlug: 'launch-a-podcast' } });
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Intro scenes={stubs} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  made.length = 0;
  window.localStorage.clear();
  introSound.reset();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('AudioContext', FakeContext);
});

afterEach(() => {
  introSound.reset();
  vi.unstubAllGlobals();
});

describe('intro sound', () => {
  it('does nothing where the browser has no audio', () => {
    vi.stubGlobal('AudioContext', undefined);
    expect(() => introSound.cue('swell')).not.toThrow();
    expect(made).toHaveLength(0);
  });

  it('every cue makes sound on one shared context', () => {
    for (const c of ['swell', 'tick', 'key', 'whoosh', 'catch', 'connect', 'finale'] as const) {
      const before = made[0] ? made[0].oscillators + made[0].sources : 0;
      introSound.cue(c);
      expect(made[0]!.oscillators + made[0]!.sources).toBeGreaterThan(before);
    }
    expect(made).toHaveLength(1);
  });

  it('muted plays nothing, and the choice is remembered', () => {
    introSound.setMuted(true);
    introSound.cue('finale');
    expect(made).toHaveLength(0);
    introSound.reset();
    expect(introSound.muted()).toBe(true);
    introSound.setMuted(false);
    introSound.reset();
    expect(introSound.muted()).toBe(false);
  });

  it('a context the browser has not unlocked drops the cue instead of playing it late', async () => {
    introSound.cue('tick');
    const ctx = made[0]!;
    const had = ctx.oscillators;
    ctx.state = 'suspended';
    ctx.resume.mockImplementation(async () => undefined);
    introSound.cue('swell');
    await Promise.resolve();
    await Promise.resolve();
    expect(ctx.resume).toHaveBeenCalled();
    expect(ctx.oscillators).toBe(had);
  });

  it('the intro opens with the swell, whooshes between scenes and ends on the chord', () => {
    const cue = vi.spyOn(introSound, 'cue');
    const view = mountIntro();
    expect(cue.mock.calls.map((c) => c[0])).toEqual(['swell']);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(cue.mock.calls.map((c) => c[0])).toEqual(['swell', 'whoosh', 'finale', 'whoosh']);
    view.unmount();
    expect(made[0]!.closed).toBe(true);
  });

  it('Mute silences the intro at once and turns into Unmute', () => {
    mountIntro();
    const ctx = made[0]!;
    fireEvent.click(screen.getByRole('button', { name: 'Mute' }));
    expect(ctx.master!.gain.value).toBe(0);
    expect(window.localStorage.getItem('gp.intro.muted')).toBe('1');
    const before = ctx.oscillators + ctx.sources;
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(ctx.oscillators + ctx.sources).toBe(before);
    fireEvent.click(screen.getByRole('button', { name: 'Unmute' }));
    expect(screen.getByRole('button', { name: 'Mute' })).toBeInTheDocument();
    expect(window.localStorage.getItem('gp.intro.muted')).toBeNull();
  });

  it('the scripted cursor reports each press', async () => {
    const root = document.createElement('div');
    root.innerHTML = '<button class="go">Go</button>';
    document.body.appendChild(root);
    const onPress = vi.fn();
    await play([{ click: '.go', times: 2, gap: 1 }], root, new AbortController().signal, { moveMs: 1, onPress });
    expect(onPress).toHaveBeenCalledTimes(2);
    root.remove();
  });

  it('the scripted cursor reports each typed character', async () => {
    const root = document.createElement('div');
    root.innerHTML = '<input class="name" />';
    document.body.appendChild(root);
    const onKey = vi.fn();
    await play([{ type: '.name', text: 'Plan', cps: 1000 }], root, new AbortController().signal, { onKey });
    expect(onKey).toHaveBeenCalledTimes(4);
    expect(root.querySelector('input')!.value).toBe('Plan');
    root.remove();
  });
});
