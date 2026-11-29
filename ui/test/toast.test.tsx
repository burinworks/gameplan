import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setErrorLine } from '../src/api/hooks';
import { Toaster } from '../src/ui/Toaster';
import { Undo } from '../src/ui/Undo';
import { TOAST_MS, toast } from '../src/ui/toast';

describe('toasts', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('an error shows as an alert toast and goes away after 6s', () => {
    render(<Toaster />);
    act(() => setErrorLine('Would create a loop'));
    expect(screen.getByRole('alert')).toHaveTextContent('Would create a loop');
    act(() => vi.advanceTimersByTime(TOAST_MS));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('the same error twice shows once', () => {
    render(<Toaster />);
    act(() => {
      setErrorLine('Oops');
      setErrorLine('Oops');
    });
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('× closes a toast and counts as it expiring', () => {
    const onExpire = vi.fn();
    render(<Toaster />);
    act(() => void toast({ message: 'Saved', onExpire }));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText('Saved')).toBeNull();
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it('pressing the action runs it and not onExpire', () => {
    const onClick = vi.fn();
    const onExpire = vi.fn();
    render(<Toaster />);
    act(() => void toast({ message: 'To-do removed', action: { label: 'Undo', onClick }, onExpire }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    act(() => vi.advanceTimersByTime(TOAST_MS));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onExpire).not.toHaveBeenCalled();
  });

  it('a fourth toast pushes the oldest out, which expires it', () => {
    const first = vi.fn();
    render(<Toaster />);
    act(() => {
      toast({ message: 'one', onExpire: first });
      toast({ message: 'two' });
      toast({ message: 'three' });
      toast({ message: 'four' });
    });
    expect(screen.queryByText('one')).toBeNull();
    expect(screen.getByText('four')).toBeInTheDocument();
    expect(first).toHaveBeenCalledTimes(1);
  });

  it('hovering the stack holds the clock', () => {
    render(<Toaster />);
    act(() => void toast({ message: 'Hold me' }));
    act(() => vi.advanceTimersByTime(TOAST_MS - 1000));
    fireEvent.mouseEnter(screen.getByLabelText('Notifications'));
    act(() => vi.advanceTimersByTime(TOAST_MS * 2));
    expect(screen.getByText('Hold me')).toBeInTheDocument();
    fireEvent.mouseLeave(screen.getByLabelText('Notifications'));
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.queryByText('Hold me')).toBeNull();
  });

  it('an Undo toast outlives the component that showed it', () => {
    const onExpire = vi.fn();
    render(<Toaster />);
    const row = render(<Undo message="Entry deleted" onUndo={() => {}} onExpire={onExpire} />);
    row.unmount();
    expect(screen.getByText('Entry deleted')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(TOAST_MS));
    expect(onExpire).toHaveBeenCalledTimes(1);
  });
});
