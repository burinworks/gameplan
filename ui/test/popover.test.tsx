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

  it('sits gap px below its anchor, nudged sideways', async () => {
    render(<Dialog gap={6} nudge={-8} />);
    await userEvent.click(screen.getByText('Open dialog'));
    const box = screen.getByRole('dialog', { name: 'Form' });
    expect(box.style.top).toBe('126px');
    expect(box.style.left).toBe('192px');
  });

  it('opens above its anchor when there is no room below', async () => {
    const h = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(300);
    try {
      render(<Dialog gap={6} anchorTop={600} />);
      await userEvent.click(screen.getByText('Open dialog'));
      const box = screen.getByRole('dialog', { name: 'Form' });
      expect(box.style.top).toBe(`${600 - 6 - 300}px`);
      expect(box).toHaveAttribute('data-origin', 'bottom-left');
    } finally {
      h.mockRestore();
    }
  });

  it('a dialog keeps Tab and arrow keys for its fields', async () => {
    render(<Dialog />);
    await userEvent.click(screen.getByText('Open dialog'));
    const name = screen.getByRole('textbox', { name: 'Name' });
    expect(name).toHaveFocus();
    expect(fireEvent.keyDown(name, { key: 'ArrowUp' })).toBe(true);
    await userEvent.tab();
    expect(screen.getByRole('dialog', { name: 'Form' })).toHaveAttribute('data-state', 'open');
    expect(screen.getByRole('button', { name: 'Inner' })).toHaveFocus();
  });

  it('focus picks the first focused element', async () => {
    render(<Dialog focus="[data-first]" />);
    await userEvent.click(screen.getByText('Open dialog'));
    expect(screen.getByRole('button', { name: 'Inner' })).toHaveFocus();
  });

  it('a click inside a popover opened from it does not close it', async () => {
    render(<Dialog nested />);
    await userEvent.click(screen.getByText('Open dialog'));
    await userEvent.click(screen.getByRole('button', { name: 'Inner' }));
    fireEvent.mouseDown(screen.getByRole('menuitem', { name: 'Deep' }));
    expect(screen.getByRole('dialog', { name: 'Form' })).toHaveAttribute('data-state', 'open');
    fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Deep' }), { key: 'Escape' });
    expect(screen.queryByRole('menu', { name: 'Deeper' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Form' })).toHaveAttribute('data-state', 'open');
  });
});

function Dialog({ gap, nudge, focus, nested, anchorTop = 100 }: { gap?: number; nudge?: number; focus?: string; nested?: boolean; anchorTop?: number }) {
  const btn = useRef<HTMLButtonElement>(null);
  const inner = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [deep, setDeep] = useState(false);
  const rect = (el: HTMLButtonElement | null) => {
    btn.current = el;
    if (el) el.getBoundingClientRect = () => ({ top: anchorTop, bottom: anchorTop + 20, left: 200, right: 300, width: 100, height: 20, x: 200, y: anchorTop, toJSON: () => ({}) });
  };
  return (
    <>
      <button ref={rect} type="button" onClick={() => setOpen((o) => !o)}>
        Open dialog
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={btn} label="Form" role="dialog" align="start" gap={gap} nudge={nudge} focus={focus}>
        <input aria-label="Name" />
        <button ref={inner} type="button" data-first onClick={() => setDeep((d) => !d)}>
          Inner
        </button>
        {nested && (
          <Popover open={deep} onClose={() => setDeep(false)} anchor={inner} label="Deeper">
            <button type="button" role="menuitem" tabIndex={-1}>
              Deep
            </button>
          </Popover>
        )}
      </Popover>
    </>
  );
}

