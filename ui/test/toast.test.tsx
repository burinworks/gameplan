import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setErrorLine } from '../src/api/hooks';
import { Toaster } from '../src/ui/Toaster';
import { Undo } from '../src/ui/Undo';
import { MOTION } from '../src/ui/motion';
import { TOAST_MS, dismissToast, pauseToasts, resetToasts, resumeToasts, toast, useToasts } from '../src/ui/toast';

describe('toasts', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('an error shows as an alert toast and goes away after 6s', () => {
    render(<Toaster />);
    act(() => setErrorLine('Would create a loop'));
    expect(screen.getByRole('alert')).toHaveTextContent('Would create a loop');
    act(() => vi.advanceTimersByTime(TOAST_MS));
    expect(screen.getByRole('alert').closest('.gp-toast')).toHaveAttribute('data-state', 'closing');
    act(() => vi.advanceTimersByTime(MOTION.d2));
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
    expect(onExpire).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(MOTION.d2));
    expect(screen.queryByText('Saved')).toBeNull();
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
    act(() => vi.advanceTimersByTime(MOTION.d2));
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
    act(() => vi.advanceTimersByTime(1000 + MOTION.d2));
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
  it('a dismissed toast leaves, then goes', () => {
    render(<Toaster />);
    let id = 0;
    act(() => void (id = toast({ message: 'Bye' })));
    act(() => dismissToast(id));
    expect(screen.getByText('Bye').closest('.gp-toast')).toHaveAttribute('data-state', 'closing');
    act(() => vi.advanceTimersByTime(MOTION.d2 - 1));
    expect(screen.getByText('Bye')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByText('Bye')).toBeNull();
  });

  it('the same toast while it leaves comes back instead of stacking', () => {
    let list: ReturnType<typeof useToasts> = [];
    function Spy() {
      list = useToasts();
      return null;
    }
    render(
      <>
        <Toaster />
        <Spy />
      </>,
    );
    let id = 0;
    act(() => void (id = toast({ message: 'Saved' })));
    act(() => dismissToast(id));
    act(() => void toast({ message: 'Saved' }));
    expect(list).toHaveLength(1);
    expect(list[0]!.leaving).toBe(false);
    act(() => vi.advanceTimersByTime(MOTION.d2 * 2));
    expect(screen.getByText('Saved').closest('.gp-toast')).toHaveAttribute('data-state', 'open');
  });
});

describe('toast life', () => {
  it('a toast shown while the stack is held starts its clock on release', () => {
    vi.useFakeTimers();
    resetToasts();
    pauseToasts();
    const expired = vi.fn();
    toast({ message: 'Saved', onExpire: expired });
    vi.advanceTimersByTime(TOAST_MS * 2);
    expect(expired).not.toHaveBeenCalled();
    resumeToasts();
    vi.advanceTimersByTime(TOAST_MS - 1);
    expect(expired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(expired).toHaveBeenCalledTimes(1);
    resetToasts();
    vi.useRealTimers();
  });
});
