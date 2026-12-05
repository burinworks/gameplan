import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { OFFLINE_CAPTURE, useCaptureField } from '../src/lib/useCaptureField';
import { mockFetch } from './setup';

function hook(post: (b: { text: string }) => unknown = (b) => ({ id: 'i1', text: b.text })) {
  const calls: { url: string; body: unknown }[] = [];
  mockFetch({
    'POST /api/inbox': (r: { url: string; body: { text: string } }) => {
      calls.push(r);
      return post(r.body);
    },
    'POST /api/inbox/i1/triage': (r: { url: string; body: unknown }) => {
      calls.push(r);
      return { item: { id: 'i1' } };
    },
  });
  const qc = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return { calls, ...renderHook(() => useCaptureField({ toastErrors: false }), { wrapper }) };
}

describe('useCaptureField', () => {
  it('blank text is ignored', async () => {
    const { result, calls } = hook();
    act(() => result.current.setText('   '));
    await act(() => result.current.submit());
    expect(calls).toHaveLength(0);
  });

  it('trims, posts, clears and remembers the item', async () => {
    const { result, calls } = hook();
    act(() => result.current.setText('  Milk '));
    await act(() => result.current.submit());
    expect(calls[0]!.body).toEqual({ text: 'Milk' });
    expect(result.current.text).toBe('');
    expect(result.current.lastAdded).toMatchObject({ id: 'i1' });
  });

  it('a second submit while the first is pending sends nothing', async () => {
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const { result, calls } = hook(async (b) => {
      await held;
      return { id: 'i1', text: b.text };
    });
    act(() => result.current.setText('Milk'));
    let first!: Promise<void>;
    act(() => {
      first = result.current.submit();
      void result.current.submit();
    });
    expect(result.current.pending).toBe(true);
    release();
    await act(() => first);
    expect(calls).toHaveLength(1);
  });

  it('an error keeps the text and says why', async () => {
    const { result } = hook(() => Response.json({ error: { code: 'invalid', message: 'text is too long' } }, { status: 400 }));
    act(() => result.current.setText('Milk'));
    await act(() => result.current.submit());
    expect(result.current.text).toBe('Milk');
    expect(result.current.error).toBe('text is too long');
  });

  it('a network failure says the text is still here', async () => {
    const { result } = hook();
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
    act(() => result.current.setText('Milk'));
    await act(() => result.current.submit());
    expect(result.current.error).toBe(OFFLINE_CAPTURE);
  });

  it('undo dismisses the last captured item', async () => {
    const { result, calls } = hook();
    act(() => result.current.setText('Milk'));
    await act(() => result.current.submit());
    await act(() => result.current.undo());
    expect(calls[1]).toMatchObject({ url: '/api/inbox/i1/triage', body: { as: 'dismiss' } });
    expect(result.current.lastAdded).toBeNull();
  });
});
