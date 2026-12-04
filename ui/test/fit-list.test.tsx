import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FitList, FIT_MAX } from '../src/screens/home/FitList';

const items = Array.from({ length: 14 }, (_, i) => ({ id: `t${i + 1}`, title: `Task ${i + 1}` }));

/** jsdom has no layout: give the list a height and every row a height, and let tests fire the resize. */
function layout(listH: number, rowH = 40) {
  let fire: () => void = () => {};
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: () => void) {
        fire = cb;
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('home-fit') ? listH : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains('home-fit__row')) return rowH;
    if (this.classList.contains('home-fit__more')) return 28;
    return 0;
  });
  return () => act(() => fire());
}

const renderList = (onOpen = vi.fn(), list = items) =>
  render(
    <FitList
      title="Rescheduled"
      items={list}
      itemKey={(t) => t.id}
      renderItem={(t, open) => (
        <button type="button" onClick={open}>
          {t.title}
        </button>
      )}
      onOpen={onOpen}
    />,
  );

describe('FitList', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows only the rows that fit and a See all banner with the total', () => {
    const resize = layout(150);
    renderList();
    resize();
    // 150px: the banner (28) leaves 122 → 3 rows of 40
    expect(screen.getAllByRole('button', { name: /^Task/ })).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'See all 14' })).toBeInTheDocument();
  });

  it('never shows more than the cap, even with room', () => {
    const resize = layout(2000);
    renderList();
    resize();
    expect(screen.getAllByRole('button', { name: /^Task/ })).toHaveLength(FIT_MAX);
    expect(screen.getByRole('button', { name: 'See all 14' })).toBeInTheDocument();
  });

  it('no banner when everything fits', () => {
    const resize = layout(400);
    renderList(vi.fn(), items.slice(0, 3));
    resize();
    expect(screen.getAllByRole('button', { name: /^Task/ })).toHaveLength(3);
    expect(screen.queryByRole('button', { name: /See all/ })).toBeNull();
  });

  it('when a row and the banner do not both fit, only the banner shows (nothing is cut off)', () => {
    const resize = layout(60);
    renderList();
    resize();
    expect(screen.queryAllByRole('button', { name: /^Task/ })).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'See all 14' })).toBeInTheDocument();
  });

  it('a single item still shows when there is room for its row', () => {
    const resize = layout(45);
    renderList(vi.fn(), items.slice(0, 1));
    resize();
    expect(screen.getAllByRole('button', { name: /^Task/ })).toHaveLength(1);
  });

  it('See all opens every item; picking one opens it and closes the sheet', async () => {
    const onOpen = vi.fn();
    const resize = layout(150);
    renderList(onOpen);
    resize();
    await userEvent.click(screen.getByRole('button', { name: 'See all 14' }));
    const sheet = screen.getByRole('dialog', { name: 'Rescheduled' });
    expect(within(sheet).getAllByRole('button', { name: /^Task/ })).toHaveLength(14);
    await userEvent.click(within(sheet).getByRole('button', { name: 'Task 12' }));
    expect(onOpen).toHaveBeenCalledWith(items[11]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
