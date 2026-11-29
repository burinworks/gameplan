import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TreeTodo } from '../src/api/types';
import { Todos } from '../src/pane/Todos';
import { mockFetch } from './setup';

const ROW = 34;
const GAP = 2;

const td = (id: string, title: string, ord: number): TreeTodo => ({ id, taskId: 't1', title, done: false, doneAt: null, ord, after: [], archivedAt: null, state: 'open' }) as TreeTodo;
const TODOS = [td('a', 'Alpha', 0), td('b', 'Bravo', 1), td('c', 'Charlie', 2)];

/** jsdom has no layout: each to-do row is ROW tall, GAP apart, in DOM order. */
function fakeLayout() {
  const orig = Element.prototype.getBoundingClientRect;
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this instanceof HTMLElement && this.dataset.todo) {
      const rows = [...document.querySelectorAll<HTMLElement>('[data-todo]')];
      const top = rows.indexOf(this) * (ROW + GAP);
      return { top, bottom: top + ROW, height: ROW, left: 0, right: 300, width: 300, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
    }
    return orig.call(this);
  });
}

function mount(reorder: unknown = { ok: true }) {
  const fetchMock = mockFetch({ 'POST /api/reorder': reorder, '/api/projects/acme': {} });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <Todos taskId="t1" todos={TODOS} />
    </QueryClientProvider>,
  );
  return fetchMock;
}

const titles = () => [...document.querySelectorAll('[data-todo] .gp-todo__title')].map((e) => e.textContent);
const row = (title: string) => screen.getByText(title).closest('[data-todo]') as HTMLElement;
const reorders = (f: ReturnType<typeof mockFetch>) =>
  f.mock.calls.filter(([url, init]) => String(url).endsWith('/api/reorder') && init?.method === 'POST').map(([, init]) => JSON.parse(String(init!.body)));

beforeEach(fakeLayout);
afterEach(() => vi.restoreAllMocks());

describe('to-do drag and drop (pointer)', () => {
  it('grabbing the row body lifts it, follows the pointer, slides the others and commits on drop', async () => {
    const f = mount();
    const alpha = row('Alpha');
    fireEvent.pointerDown(screen.getByText('Alpha'), { pointerId: 1, button: 0, clientY: 10 });
    fireEvent.pointerMove(alpha, { pointerId: 1, clientY: 30 });
    expect(alpha).toHaveClass('is-lifted');
    expect(alpha.style.transform).toBe('translateY(20px)');
    // Past Bravo's middle: Bravo slides up into Alpha's place.
    fireEvent.pointerMove(alpha, { pointerId: 1, clientY: 10 + ROW + GAP + 4 });
    expect(row('Bravo').style.transform).toBe(`translateY(${-(ROW + GAP)}px)`);
    expect(row('Charlie').style.transform).toBe('');
    fireEvent.pointerUp(alpha, { pointerId: 1, clientY: 10 + ROW + GAP + 4 });
    expect(titles()).toEqual(['Bravo', 'Alpha', 'Charlie']);
    expect(alpha).not.toHaveClass('is-lifted');
    await waitFor(() => expect(reorders(f)).toEqual([{ entity: 'todo', ids: ['b', 'a', 'c'] }]));
  });

  it('the grip handle starts a drag too; moving to the end puts it last', async () => {
    const f = mount();
    const grip = screen.getByRole('button', { name: 'Reorder Alpha' });
    fireEvent.pointerDown(grip, { pointerId: 1, button: 0, clientY: 10 });
    fireEvent.pointerMove(grip, { pointerId: 1, clientY: 10 + 2 * (ROW + GAP) + 10 });
    expect(row('Bravo').style.transform).toBe(`translateY(${-(ROW + GAP)}px)`);
    expect(row('Charlie').style.transform).toBe(`translateY(${-(ROW + GAP)}px)`);
    fireEvent.pointerUp(grip, { pointerId: 1 });
    expect(titles()).toEqual(['Bravo', 'Charlie', 'Alpha']);
    await waitFor(() => expect(reorders(f)).toEqual([{ entity: 'todo', ids: ['b', 'c', 'a'] }]));
  });

  it('a press without movement is not a drag (the checkbox and menu still work)', () => {
    const f = mount();
    fireEvent.pointerDown(screen.getByText('Alpha'), { pointerId: 1, button: 0, clientY: 10 });
    fireEvent.pointerMove(row('Alpha'), { pointerId: 1, clientY: 12 });
    fireEvent.pointerUp(row('Alpha'), { pointerId: 1 });
    expect(row('Alpha')).not.toHaveClass('is-lifted');
    expect(reorders(f)).toEqual([]);
  });

  it('Esc cancels a pointer drag: nothing moves, nothing is written', () => {
    const f = mount();
    const alpha = row('Alpha');
    fireEvent.pointerDown(screen.getByText('Alpha'), { pointerId: 1, button: 0, clientY: 10 });
    fireEvent.pointerMove(alpha, { pointerId: 1, clientY: 80 });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(alpha).not.toHaveClass('is-lifted');
    expect(row('Bravo').style.transform).toBe('');
    fireEvent.pointerUp(alpha, { pointerId: 1, clientY: 80 });
    expect(titles()).toEqual(['Alpha', 'Bravo', 'Charlie']);
    expect(reorders(f)).toEqual([]);
  });

  it('rolls the order back when the engine refuses the write', async () => {
    const f = mount(() => Response.json({ error: { code: 'invalid', message: 'nope' } }, { status: 400 }));
    const alpha = row('Alpha');
    fireEvent.pointerDown(screen.getByText('Alpha'), { pointerId: 1, button: 0, clientY: 10 });
    fireEvent.pointerMove(alpha, { pointerId: 1, clientY: 10 + ROW + GAP + 4 });
    fireEvent.pointerUp(alpha, { pointerId: 1 });
    expect(titles()).toEqual(['Bravo', 'Alpha', 'Charlie']);
    await waitFor(() => expect(reorders(f)).toHaveLength(1));
    await waitFor(() => expect(titles()).toEqual(['Alpha', 'Bravo', 'Charlie']));
  });
});

describe('to-do drag and drop (keyboard)', () => {
  it('Space picks up, arrows move, Space drops — announced in a live region', async () => {
    const f = mount();
    const grip = screen.getByRole('button', { name: 'Reorder Alpha' });
    grip.focus();
    fireEvent.keyDown(grip, { key: ' ' });
    expect(row('Alpha')).toHaveClass('is-lifted');
    const live = document.querySelector('[aria-live="assertive"]')!;
    expect(live.textContent).toMatch(/Picked up Alpha\. Position 1 of 3/);
    fireEvent.keyDown(grip, { key: 'ArrowDown' });
    fireEvent.keyDown(screen.getByRole('button', { name: 'Reorder Alpha' }), { key: 'ArrowDown' });
    // The rows slide; the DOM order changes on drop.
    expect(row('Alpha').style.transform).toBe(`translateY(${2 * (ROW + GAP)}px)`);
    expect(row('Bravo').style.transform).toBe(`translateY(${-(ROW + GAP)}px)`);
    expect(row('Charlie').style.transform).toBe(`translateY(${-(ROW + GAP)}px)`);
    expect(live.textContent).toMatch(/Alpha, position 3 of 3/);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Reorder Alpha' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Reorder Alpha' }), { key: ' ' });
    expect(row('Alpha')).not.toHaveClass('is-lifted');
    expect(titles()).toEqual(['Bravo', 'Charlie', 'Alpha']);
    expect(live.textContent).toMatch(/Dropped Alpha at position 3 of 3/);
    await waitFor(() => expect(reorders(f)).toEqual([{ entity: 'todo', ids: ['b', 'c', 'a'] }]));
  });

  it('Esc cancels a keyboard move and puts the row back, without closing anything else', () => {
    const f = mount();
    const escapes: string[] = [];
    const onEsc = (e: KeyboardEvent) => void (e.key === 'Escape' && escapes.push(e.key));
    document.addEventListener('keydown', onEsc);
    const grip = screen.getByRole('button', { name: 'Reorder Charlie' });
    grip.focus();
    fireEvent.keyDown(grip, { key: ' ' });
    fireEvent.keyDown(screen.getByRole('button', { name: 'Reorder Charlie' }), { key: 'ArrowUp' });
    expect(row('Charlie').style.transform).toBe(`translateY(${-(ROW + GAP)}px)`);
    expect(row('Bravo').style.transform).toBe(`translateY(${ROW + GAP}px)`);
    act(() => {
      fireEvent.keyDown(screen.getByRole('button', { name: 'Reorder Charlie' }), { key: 'Escape' });
    });
    expect(titles()).toEqual(['Alpha', 'Bravo', 'Charlie']);
    expect(row('Charlie').style.transform).toBe('');
    expect(row('Bravo').style.transform).toBe('');
    expect(document.querySelector('[aria-live="assertive"]')!.textContent).toMatch(/cancelled/i);
    expect(escapes).toEqual([]);
    document.removeEventListener('keydown', onEsc);
    expect(reorders(f)).toEqual([]);
  });

  it('arrows do nothing until the row is picked up', () => {
    const f = mount();
    const grip = screen.getByRole('button', { name: 'Reorder Alpha' });
    fireEvent.keyDown(grip, { key: 'ArrowDown' });
    expect(titles()).toEqual(['Alpha', 'Bravo', 'Charlie']);
    expect(reorders(f)).toEqual([]);
  });
});
