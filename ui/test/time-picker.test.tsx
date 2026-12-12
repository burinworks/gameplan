import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { formatTime, TimePicker } from '../src/ui/TimePicker';

function setup(value: string, h12 = false) {
  const onChange = vi.fn();
  render(<TimePicker label="Send at" value={value} h12={h12} onChange={onChange} />);
  const group = screen.getByRole('group', { name: 'Send at' });
  const seg = (name: string) => within(group).getByRole('spinbutton', { name });
  return { onChange, group, seg };
}

describe('formatTime', () => {
  it.each([
    [0, false, '00:00'],
    [0, true, '12:00 AM'],
    [12 * 60, true, '12:00 PM'],
    [21 * 60 + 5, true, '9:05 PM'],
    [23 * 60 + 59, false, '23:59'],
  ])('%i minutes, 12h=%s → %s', (m, h12, out) => {
    expect(formatTime(m, h12)).toBe(out);
  });
});

describe('TimePicker', () => {
  it('24h: hour and minute segments, no AM/PM', () => {
    const { seg, group } = setup('09:00');
    expect(seg('Hours')).toHaveAttribute('aria-valuetext', '09');
    expect(seg('Minutes')).toHaveAttribute('aria-valuetext', '00');
    expect(within(group).queryByRole('spinbutton', { name: 'AM/PM' })).toBeNull();
  });

  it('12h: 21:30 reads 9 : 30 PM', () => {
    const { seg } = setup('21:30', true);
    expect(seg('Hours')).toHaveTextContent('9');
    expect(seg('Hours')).toHaveAttribute('aria-valuetext', '9 PM');
    expect(seg('Minutes')).toHaveTextContent('30');
    expect(seg('AM/PM')).toHaveTextContent('PM');
  });

  it('arrow keys wrap and the value saves when focus leaves the field', () => {
    const { seg, onChange } = setup('23:00');
    fireEvent.keyDown(seg('Hours'), { key: 'ArrowUp' });
    expect(seg('Hours')).toHaveAttribute('aria-valuetext', '00');
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(seg('Minutes'), { key: 'ArrowDown' });
    expect(seg('Minutes')).toHaveAttribute('aria-valuetext', '59');
    act(() => seg('Minutes').blur());
    fireEvent.focusOut(seg('Minutes'), { relatedTarget: document.body });
    expect(onChange).toHaveBeenLastCalledWith('00:59');
  });

  it('PageUp moves minutes by 15', () => {
    const { seg } = setup('09:10');
    fireEvent.keyDown(seg('Minutes'), { key: 'PageUp' });
    expect(seg('Minutes')).toHaveAttribute('aria-valuetext', '25');
  });

  it('typing digits fills hours, jumps to minutes, and Enter saves', () => {
    const { seg, onChange } = setup('09:00');
    seg('Hours').focus();
    fireEvent.keyDown(seg('Hours'), { key: '7' });
    expect(seg('Minutes')).toHaveFocus();
    fireEvent.keyDown(seg('Minutes'), { key: '4' });
    fireEvent.keyDown(seg('Minutes'), { key: '5' });
    fireEvent.keyDown(seg('Minutes'), { key: 'Enter' });
    expect(onChange).toHaveBeenLastCalledWith('07:45');
  });

  it('two hour digits: 1 then 8 makes 18', () => {
    const { seg, onChange } = setup('09:00');
    seg('Hours').focus();
    fireEvent.keyDown(seg('Hours'), { key: '1' });
    expect(seg('Hours')).toHaveFocus();
    fireEvent.keyDown(seg('Hours'), { key: '8' });
    fireEvent.keyDown(seg('Minutes'), { key: 'Enter' });
    expect(onChange).toHaveBeenLastCalledWith('18:00');
  });

  it('12h: P switches to PM', () => {
    const { seg, onChange } = setup('09:00', true);
    fireEvent.keyDown(seg('AM/PM'), { key: 'p' });
    fireEvent.keyDown(seg('AM/PM'), { key: 'Enter' });
    expect(onChange).toHaveBeenLastCalledWith('21:00');
  });

  it('the list offers presets and every 15 minutes; picking one saves at once', async () => {
    const { onChange } = setup('09:00');
    await userEvent.click(screen.getByRole('button', { name: 'Choose Send at' }));
    const list = await screen.findByRole('listbox', { name: 'Send at' });
    expect(within(list).getAllByRole('option')).toHaveLength(96);
    expect(within(list).getByRole('option', { name: '09:00' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(screen.getByRole('button', { name: '18:00' }));
    expect(onChange).toHaveBeenLastCalledWith('18:00');
    await waitFor(() => expect(screen.queryByRole('listbox', { name: 'Send at' })).toBeNull());
  });

  it('a time off the 15-minute grid shows as a custom row', async () => {
    setup('09:10');
    await userEvent.click(screen.getByRole('button', { name: 'Choose Send at' }));
    const list = await screen.findByRole('listbox', { name: 'Send at' });
    expect(within(list).getAllByRole('option')[0]).toHaveAccessibleName('09:10 (custom)');
  });
});
