import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Button } from '../src/ui/Button';
import { MOTION } from '../src/ui/motion';
import { Tooltip } from '../src/ui/Tooltip';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.advanceTimersByTime(MOTION.tipGrace + MOTION.d1 + 10);
  vi.useRealTimers();
});

const tip = () => document.querySelector('.gp-tooltip');

function Two() {
  return (
    <>
      <Tooltip label="First">
        <button type="button">A</button>
      </Tooltip>
      <Tooltip label="Second">
        <button type="button">B</button>
      </Tooltip>
    </>
  );
}

describe('Tooltip', () => {
  it('the first tooltip waits 400ms', () => {
    render(<Two />);
    fireEvent.pointerEnter(screen.getByText('A'));
    act(() => void vi.advanceTimersByTime(MOTION.tipDelay - 1));
    expect(tip()).toBeNull();
    act(() => void vi.advanceTimersByTime(1));
    expect(screen.getByRole('tooltip')).toHaveTextContent('First');
    expect(tip()).not.toHaveAttribute('data-instant');
  });

  it('closes when the pointer is elsewhere without a leave (an anchor that became disabled), so later tooltips wait again', () => {
    render(<Two />);
    fireEvent.pointerEnter(screen.getByText('A'));
    act(() => void vi.advanceTimersByTime(MOTION.tipDelay));
    expect(screen.getByRole('tooltip')).toHaveTextContent('First');
    fireEvent.pointerMove(screen.getByText('A'));
    expect(screen.getByRole('tooltip')).toHaveAttribute('data-state', 'open');
    fireEvent.pointerMove(document.body);
    act(() => void vi.advanceTimersByTime(MOTION.tipGrace + MOTION.d1 + 10));
    expect(tip()).toBeNull();
    fireEvent.pointerEnter(screen.getByText('B'));
    expect(tip()).toBeNull();
  });

  it('a neighbour shows instantly', () => {
    render(<Two />);
    fireEvent.pointerEnter(screen.getByText('A'));
    act(() => void vi.advanceTimersByTime(MOTION.tipDelay));
    fireEvent.pointerLeave(screen.getByText('A'));
    act(() => void vi.advanceTimersByTime(100));
    fireEvent.pointerEnter(screen.getByText('B'));
    const b = screen.getByRole('tooltip', { name: 'Second' });
    expect(b).toHaveAttribute('data-instant');
  });

  it('after the grace period the delay comes back', () => {
    render(<Two />);
    fireEvent.pointerEnter(screen.getByText('A'));
    act(() => void vi.advanceTimersByTime(MOTION.tipDelay));
    fireEvent.pointerLeave(screen.getByText('A'));
    act(() => void vi.advanceTimersByTime(MOTION.tipGrace + MOTION.d1 + 1));
    fireEvent.pointerEnter(screen.getByText('B'));
    expect(screen.queryByRole('tooltip', { name: 'Second' })).toBeNull();
  });

  it('hides on pointer down and on Esc', () => {
    render(<Two />);
    const a = screen.getByText('A');
    fireEvent.pointerEnter(a);
    act(() => void vi.advanceTimersByTime(MOTION.tipDelay));
    fireEvent.pointerDown(a);
    expect(tip()).toHaveAttribute('data-state', 'closing');
    act(() => void vi.advanceTimersByTime(MOTION.d1));
    expect(tip()).toBeNull();
    fireEvent.pointerLeave(a);
    fireEvent.pointerEnter(a);
    act(() => void vi.advanceTimersByTime(MOTION.tipDelay));
    expect(tip()).not.toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(tip()).toBeNull();
  });

  it('Button tooltip shows on hover and sets no title', () => {
    render(<Button variant="icon" icon="trash" label="Dismiss" tooltip="Dismiss" />);
    const btn = screen.getByRole('button', { name: 'Dismiss' });
    expect(btn).not.toHaveAttribute('title');
    fireEvent.pointerEnter(btn);
    act(() => void vi.advanceTimersByTime(MOTION.tipDelay));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Dismiss');
  });
});
