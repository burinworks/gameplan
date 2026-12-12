import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { removeWithUndo, usePendingRemovals } from '../src/ui/pendingRemoval';
import { TOAST_MS } from '../src/ui/toast';
import { Toaster } from '../src/ui/Toaster';

function Row({ id }: { id: string }) {
  return usePendingRemovals().has(id) ? null : <p>{id}</p>;
}

afterEach(() => vi.useRealTimers());

describe('remove with undo', () => {
  it('a removed row stays hidden when its list is closed and reopened, then the removal goes through once', () => {
    vi.useFakeTimers();
    const commit = vi.fn();
    const first = render(<Row id="a" />);
    act(() => removeWithUndo('a', 'To-do removed', commit));
    expect(screen.queryByText('a')).toBeNull();
    first.unmount();
    render(<Row id="a" />);
    expect(screen.queryByText('a')).toBeNull();
    act(() => removeWithUndo('a', 'To-do removed', commit));
    act(() => void vi.advanceTimersByTime(TOAST_MS + 1000));
    expect(commit).toHaveBeenCalledTimes(1);
    expect(screen.getByText('a')).toBeInTheDocument();
  });

  it('Undo brings the row back and nothing is removed', () => {
    vi.useFakeTimers();
    const commit = vi.fn();
    render(
      <>
        <Row id="b" />
        <Toaster />
      </>,
    );
    act(() => removeWithUndo('b', 'Link removed', commit));
    act(() => screen.getByRole('button', { name: 'Undo' }).click());
    expect(screen.getByText('b')).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(TOAST_MS + 1000));
    expect(commit).not.toHaveBeenCalled();
  });
});
