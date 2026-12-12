import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/app/App';
import { ADDED_MS, REMOVED_MS, TopBar } from '../src/shell/TopBar';
import { openSettings } from '../src/screens/settings/sheetState';
import { MOTION } from '../src/ui/motion';
import { Toaster } from '../src/ui/Toaster';
import { mockFetch } from './setup';

const shellEvents = vi.hoisted(() => new Map<string, () => void>());
vi.mock('../src/shell/native', async (orig) => ({
  ...(await orig<typeof import('../src/shell/native')>()),
  onShellEvent: (name: string, cb: () => void) => {
    shellEvents.set(name, cb);
    return () => shellEvents.delete(name);
  },
}));

function renderApp() {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  mockFetch({
    '/api/projects': [],
    '/api/inbox': { count: 0, items: [] },
    '/api/overview': { archived: [], count: 0 },
    '/api/settings': { appearance: 'light', accent: '#2F6BF0' },
  });
  const { hook } = memoryLocation({ path: '/inbox' });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <Router hook={hook}>
        <App />
      </Router>
    </QueryClientProvider>,
  );
}

function renderBar(post: (body: { text: string }) => unknown = (b) => ({ id: `i-${b.text}`, text: b.text })) {
  const posts: { url: string; body: unknown }[] = [];
  mockFetch({
    'POST /api/inbox': (r: { body: { text: string }; url: string }) => {
      posts.push(r);
      return post(r.body);
    },
    'POST /api/inbox/i-Milk/triage': (r: { body: unknown; url: string }) => {
      posts.push(r);
      return { item: { id: 'i-Milk' } };
    },
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <Toaster />
      <TopBar />
    </QueryClientProvider>,
  );
  const field = screen.getByRole('textbox', { name: 'Capture to Inbox' });
  const type = (v: string) => fireEvent.change(field, { target: { value: v } });
  const enter = () => fireEvent.keyDown(field, { key: 'Enter' });
  return { field, type, enter, posts };
}

afterEach(() => vi.useRealTimers());

describe('TopBar', () => {
  it('the Quick add shortcut focuses the in-app capture field when Gameplan is in front', () => {
    const { field } = renderBar();
    field.blur();
    act(() => shellEvents.get('gp://capture')?.());
    expect(field).toHaveFocus();
  });

  it('the Quick add shortcut closes Settings first, then focuses the capture field', async () => {
    renderApp();
    const field = await screen.findByRole('textbox', { name: 'Capture to Inbox' });
    act(() => openSettings('shortcuts'));
    expect(await screen.findByRole('dialog', { name: 'Settings' })).toBeInTheDocument();
    act(() => shellEvents.get('gp://capture')?.());
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Settings' })).toBeNull());
    await waitFor(() => expect(field).toHaveFocus());
  });

  it('bar and spacer are drag regions; controls are not', () => {
    renderApp();
    const bar = screen.getByRole('toolbar');
    expect(bar).toHaveAttribute('data-tauri-drag-region');
    expect(bar.querySelector('.gp-topbar__spacer')).toHaveAttribute('data-tauri-drag-region');
    expect(screen.getByRole('textbox', { name: 'Capture to Inbox' })).not.toHaveAttribute('data-tauri-drag-region');
    expect(bar.querySelector('.gp-topbar__capture')).not.toHaveAttribute('data-tauri-drag-region');
    expect(bar.querySelector('.gp-topbar__search')).not.toHaveAttribute('data-tauri-drag-region');
  });

  it('Enter captures, clears, keeps focus, shows Added to Inbox', async () => {
    const { field, type, enter, posts } = renderBar();
    field.focus();
    type('  Milk  ');
    enter();
    await waitFor(() => expect(field).toHaveValue(''));
    expect(posts[0]!.body).toEqual({ text: 'Milk' });
    expect(field).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('Added to Inbox');
  });

  it('the Added to Inbox note leaves before it goes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const seen = new Set<string>();
    const note = (n: Node) => (n instanceof Element && n.classList.contains('gp-topbar__note') ? n : null);
    const mo = new MutationObserver((records) => {
      for (const r of records) {
        const el = note(r.target);
        if (el && r.oldValue) seen.add(r.oldValue);
        for (const n of [...r.addedNodes, ...r.removedNodes]) {
          const st = (note(n) ?? (n instanceof Element ? n.querySelector('.gp-topbar__note') : null))?.getAttribute('data-state');
          if (st) seen.add(st);
        }
      }
      const st = document.querySelector('.gp-topbar__note')?.getAttribute('data-state');
      if (st) seen.add(st);
    });
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter: ['data-state'] });
    const { type, enter } = renderBar();
    type('Milk');
    enter();
    await waitFor(() => expect(seen).toContain('open'));
    await act(async () => {});
    act(() => void vi.advanceTimersByTime(ADDED_MS));
    await waitFor(() => expect(seen).toContain('closing'));
    act(() => void vi.advanceTimersByTime(MOTION.d1));
    await waitFor(() => expect(document.querySelector('.gp-topbar__note')).toBeNull());
    mo.disconnect();
    vi.useRealTimers();
  });

  it('blank text sends nothing', () => {
    const { type, enter, posts } = renderBar();
    type('   ');
    enter();
    expect(posts).toHaveLength(0);
  });

  it('second Enter while the first capture is pending sends nothing', async () => {
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const { type, enter, posts, field } = renderBar(async (b) => {
      await held;
      return { id: `i-${b.text}`, text: b.text };
    });
    type('Milk');
    enter();
    enter();
    release();
    await waitFor(() => expect(field).toHaveValue(''));
    expect(posts).toHaveLength(1);
  });

  it('error keeps the text and shows an error toast', async () => {
    const { type, enter, field } = renderBar(() => Response.json({ error: { code: 'invalid', message: 'text is too long' } }, { status: 400 }));
    type('Milk');
    enter();
    expect(await screen.findByRole('alert')).toHaveTextContent('Text is too long');
    expect(field).toHaveValue('Milk');
  });

  it('Undo dismisses the captured item, then shows Removed', async () => {
    const { type, enter, posts } = renderBar();
    type('Milk');
    enter();
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Removed'));
    expect(posts[1]).toMatchObject({ url: '/api/inbox/i-Milk/triage', body: { as: 'dismiss' } });
  });

  it('Added note hides after 4s; a new capture restarts the timer', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { type, enter } = renderBar();
    type('Milk');
    enter();
    await screen.findByRole('status');
    act(() => vi.advanceTimersByTime(ADDED_MS - 1000));
    type('Eggs');
    enter();
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Capture to Inbox' })).toHaveValue(''));
    act(() => vi.advanceTimersByTime(ADDED_MS - 500));
    expect(screen.getByRole('status')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(600));
    act(() => vi.advanceTimersByTime(MOTION.d1));
    expect(screen.queryByRole('status')).toBeNull();
    expect(REMOVED_MS).toBe(1500);
  });

  it('under 960px the note shows inside the field', async () => {
    class RO {
      constructor(private cb: ResizeObserverCallback) {}
      observe() {
        this.cb([{ contentRect: { width: 900 } } as ResizeObserverEntry], this as unknown as ResizeObserver);
      }
      disconnect() {}
      unobserve() {}
    }
    vi.stubGlobal('ResizeObserver', RO);
    const { type, enter, field } = renderBar();
    type('Milk');
    enter();
    await waitFor(() => expect(field).toHaveAttribute('placeholder', 'Added to Inbox'));
    expect(document.querySelector('.gp-topbar__note')).toBeNull();
    expect(screen.getByRole('button', { name: 'Undo' }).closest('.gp-topbar__capture')).not.toBeNull();
  });

  it('Esc blurs the field and keeps the text', () => {
    const { field, type } = renderBar();
    field.focus();
    type('Half a thought');
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(field).not.toHaveFocus();
    expect(field).toHaveValue('Half a thought');
  });
});
