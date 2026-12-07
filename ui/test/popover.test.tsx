import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { MOTION } from '../src/ui/motion';
import { Popover } from '../src/ui/Popover';

function Harness({ items = ['One', 'Two'], search = false, children }: { items?: string[]; search?: boolean; children?: ReactNode }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <div style={{ overflow: 'hidden' }} data-testid="clip">
      <button ref={btn} type="button" onClick={() => setOpen((o) => !o)}>
        Open
      </button>
      <button type="button">Elsewhere</button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={btn} label="Pick">
        {search && <input aria-label="Find" />}
        {items.map((t) => (
          <button key={t} type="button" role="menuitem" tabIndex={-1}>
            {t}
          </button>
        ))}
        {children}
      </Popover>
    </div>
  );
}

describe('Popover', () => {
  it('renders outside its anchor’s parents', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByText('Open'));
    const menu = screen.getByRole('menu', { name: 'Pick' });
    expect(screen.getByTestId('clip')).not.toContainElement(menu);
    expect(menu.parentElement).toBe(document.body);
  });

  it('focuses the first item, or the search field', async () => {
    const { unmount } = render(<Harness />);
    await userEvent.click(screen.getByText('Open'));
    expect(screen.getByRole('menuitem', { name: 'One' })).toHaveFocus();
    unmount();
    render(<Harness search />);
    await userEvent.click(screen.getByText('Open'));
    expect(screen.getByRole('textbox', { name: 'Find' })).toHaveFocus();
  });

  it('moves focus to items that arrive after it opens', async () => {
    const { rerender } = render(<Harness items={[]} />);
    await userEvent.click(screen.getByText('Open'));
    expect(screen.getByRole('menu')).toHaveFocus();
    rerender(<Harness items={['Late']} />);
    await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Late' })).toHaveFocus());
  });

  it('Esc closes at once and returns focus to the anchor', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByText('Open'));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.getByText('Open')).toHaveFocus();
  });

  it('Tab closes at once', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByText('Open'));
    await userEvent.tab();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('an outside click closes it with a fade', () => {
    vi.useFakeTimers();
    try {
      render(<Harness />);
      fireEvent.click(screen.getByText('Open'));
      fireEvent.mouseDown(screen.getByText('Elsewhere'));
      expect(screen.getByRole('menu', { hidden: true })).toHaveAttribute('data-state', 'closing');
      act(() => void vi.advanceTimersByTime(MOTION.d1));
      expect(screen.queryByRole('menu', { hidden: true })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('clicking the anchor again closes it', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByText('Open'));
    await userEvent.click(screen.getByText('Open'));
    expect(screen.getByRole('menu', { hidden: true })).toHaveAttribute('data-state', 'closing');
  });

  it('arrow keys move between items and back to the search field', async () => {
    render(<Harness search />);
    await userEvent.click(screen.getByText('Open'));
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'One' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Two' })).toHaveFocus();
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    expect(screen.getByRole('textbox', { name: 'Find' })).toHaveFocus();
  });

  it('the trigger says it opens a menu and whether it is open', async () => {
    render(<Harness />);
    const btn = screen.getByText('Open');
    expect(btn).toHaveAttribute('aria-haspopup', 'menu');
    expect(btn).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(btn);
    expect(btn).toHaveAttribute('aria-expanded', 'true');
  });
});
