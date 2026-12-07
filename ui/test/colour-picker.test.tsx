import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { PALETTE_GRID } from '../src/lib/palette';
import { ColourPicker } from '../src/ui/ColourPicker';

function Harness({ onChange = () => {}, value = PALETTE_GRID[1]![0]!.hex }: { onChange?: (hex: string) => void; value?: string }) {
  const [v, setV] = useState(value);
  return (
    <ColourPicker
      label="Colour of Beta"
      caption="Milestone colour"
      value={v}
      onChange={(h) => {
        setV(h);
        onChange(h);
      }}
    />
  );
}

describe('ColourPicker', () => {
  it('opens a 13 x 3 grid with the selected colour checked', async () => {
    render(<Harness />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Colour of Beta' }));
    const pop = screen.getByRole('dialog', { name: 'Colour of Beta' });
    expect(within(pop).getByText('Milestone colour')).toBeInTheDocument();
    expect(within(pop).getAllByRole('radio')).toHaveLength(39);
    expect(within(pop).getByRole('radio', { name: 'Red' })).toHaveAttribute('aria-checked', 'true');
  });

  it('ArrowDown moves from Light red to Red, and arrows move in 2D', async () => {
    const user = userEvent.setup();
    render(<Harness value={PALETTE_GRID[0]![0]!.hex} />);
    await user.click(screen.getByRole('button', { name: 'Colour of Beta' }));
    expect(screen.getByRole('radio', { name: 'Light red' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('radio', { name: 'Red' })).toHaveFocus();
    await user.keyboard('{ArrowRight}{ArrowDown}');
    expect(screen.getByRole('radio', { name: 'Dark orange' })).toHaveFocus();
    await user.keyboard('{ArrowUp}{ArrowLeft}');
    expect(screen.getByRole('radio', { name: 'Red' })).toHaveFocus();
  });

  it('Enter picks the focused colour and closes', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<Harness onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: 'Colour of Beta' }));
    await user.keyboard('{ArrowRight}{Enter}');
    expect(onChange).toHaveBeenCalledWith(PALETTE_GRID[1]![1]!.hex);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('shows a colour outside the grid as a Current colour swatch', async () => {
    render(<Harness value="#123456" />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Colour of Beta' }));
    expect(screen.getAllByRole('radio')).toHaveLength(40);
    expect(screen.getByRole('radio', { name: 'Current colour' })).toHaveAttribute('aria-checked', 'true');
  });
});
