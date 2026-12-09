import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeSettings } from '../src/screens/settings/sheetState';
import { findRow, lastPatch, openSheet, pick, rowFor } from './settings-helpers';

const bridge = vi.hoisted(() => ({ setLoginItem: vi.fn(async () => undefined), setMenuBarIcon: vi.fn(async () => undefined) }));
vi.mock('../src/shell/native', async (orig) => {
  const real = await orig<typeof import('../src/shell/native')>();
  return { ...real, native: { ...real.native, ...bridge } };
});

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});
afterEach(() => {
  act(() => closeSettings());
  document.querySelectorAll('body > button').forEach((b) => b.remove());
});

describe('General', () => {
  it('two columns Launch | Menu bar & Dock; Hide window at login disabled while Open at login is off', async () => {
    openSheet('general', { open_at_login: false });
    expect(await screen.findByRole('region', { name: 'Launch' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Menu bar & Dock' })).toBeInTheDocument();
    expect(await findRow('Hide window at login')).toHaveAttribute('aria-disabled', 'true');
    expect(rowFor('Open at login')).not.toHaveAttribute('aria-disabled');
  });

  it('Open on launch saves open_to', async () => {
    openSheet('general');
    await userEvent.click(within(await findRow('Open on launch')).getByRole('radio', { name: 'Last screen' }));
    await waitFor(() => expect(lastPatch()).toEqual({ open_to: 'last' }));
  });

  it('Badge app icon saves dock_badge and the preview badge follows it', async () => {
    openSheet('general');
    expect(await screen.findByTestId('dock-badge')).toBeInTheDocument();
    await pick('Badge app icon', 'Off');
    await waitFor(() => expect(lastPatch()).toEqual({ dock_badge: 'none' }));
    await waitFor(() => expect(screen.queryByTestId('dock-badge')).toBeNull());
    await pick('Badge app icon', 'Overdue tasks');
    await waitFor(() => expect(lastPatch()).toEqual({ dock_badge: 'overdue' }));
  });

  it('Show in menu bar off hides the menu bar glyph in the preview and calls native.setMenuBarIcon(false)', async () => {
    openSheet('general');
    expect(await screen.findByTestId('menubar-glyph')).toBeInTheDocument();
    await userEvent.click(within(await findRow('Show in menu bar')).getByRole('switch'));
    await waitFor(() => expect(bridge.setMenuBarIcon).toHaveBeenCalledWith(false));
    expect(lastPatch()).toEqual({ menu_bar_icon: false });
    expect(screen.queryByTestId('menubar-glyph')).toBeNull();
  });

  it('Open at login saves then calls the bridge', async () => {
    openSheet('general');
    await userEvent.click(within(await findRow('Open at login')).getByRole('switch'));
    await waitFor(() => expect(bridge.setLoginItem).toHaveBeenCalledWith(false));
    expect(lastPatch()).toEqual({ open_at_login: false });
  });
});

describe('Appearance', () => {
  it('Accent colour has 13 presets in spec order plus a custom swatch', async () => {
    openSheet('appearance');
    const group = await screen.findByRole('radiogroup', { name: 'Accent colour' });
    expect(within(group).getAllByRole('radio').map((r) => r.getAttribute('aria-label'))).toEqual([
      'Blue', 'Indigo', 'Purple', 'Orchid', 'Pink', 'Red', 'Orange', 'Amber', 'Yellow', 'Green', 'Teal', 'Cyan', 'Graphite',
    ]);
    expect(within(group).getByRole('button', { name: 'Custom colour' })).toBeInTheDocument();
    await userEvent.click(within(group).getByRole('radio', { name: 'Pink' }));
    await waitFor(() => expect(lastPatch()).toEqual({ accent: '#D6409F' }));
  });

  it('Theme is three thumbnails and saves appearance', async () => {
    openSheet('appearance');
    const group = await screen.findByRole('radiogroup', { name: 'Theme' });
    expect(within(group).getAllByRole('radio').map((r) => r.textContent)).toEqual(['System', 'Light', 'Dark']);
    await userEvent.click(within(group).getByRole('radio', { name: 'Dark' }));
    await waitFor(() => expect(lastPatch()).toEqual({ appearance: 'dark' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('Text size, Compact mode and Reduce motion save their keys', async () => {
    openSheet('appearance');
    await userEvent.click(within(await findRow('Text size')).getByRole('radio', { name: 'Large' }));
    await waitFor(() => expect(lastPatch()).toEqual({ text_size: 'l' }));
    await userEvent.click(within(rowFor('Compact mode')).getByRole('switch'));
    await waitFor(() => expect(lastPatch()).toEqual({ compact: true }));
    await userEvent.click(within(rowFor('Reduce motion')).getByRole('radio', { name: 'On' }));
    await waitFor(() => expect(lastPatch()).toEqual({ reduce_motion: 'on' }));
  });

  it('Window transparency slider saves an integer 0–100 with Solid…Glass ends', async () => {
    openSheet('appearance');
    const row = await findRow('Window transparency');
    expect(row).toHaveTextContent('Solid');
    expect(row).toHaveTextContent('Glass');
    const slider = within(row).getByRole('slider', { name: 'Window transparency' });
    expect(slider).toHaveValue('60');
    fireEvent.change(slider, { target: { value: '35' } });
    await waitFor(() => expect(lastPatch()).toEqual({ transparency: 35 }));
  });
});

describe('Appearance › Timeline', () => {
  it('rows save their keys and the preview follows Bar labels and Show today line', async () => {
    openSheet('appearance');
    const preview = await screen.findByTestId('timeline-preview');
    expect(preview.querySelectorAll('[data-label]')).toHaveLength(3);
    await userEvent.click(within(await findRow('Bar labels')).getByRole('radio', { name: 'Hidden' }));
    await waitFor(() => expect(lastPatch()).toEqual({ bar_labels: 'hidden' }));
    await waitFor(() => expect(preview.querySelectorAll('[data-label]')).toHaveLength(0));
    await userEvent.click(within(rowFor('Show today line')).getByRole('switch'));
    await waitFor(() => expect(lastPatch()).toEqual({ today_line: false }));
    await waitFor(() => expect(preview.querySelector('.tl-today-line')).toBeNull());
    await userEvent.click(within(rowFor('Colour bars by')).getByRole('radio', { name: 'Status' }));
    await waitFor(() => expect(lastPatch()).toEqual({ bar_colour: 'status' }));
    await userEvent.click(within(rowFor('Gridlines')).getByRole('radio', { name: 'Days' }));
    await waitFor(() => expect(lastPatch()).toEqual({ grid_lines: 'days' }));
    await userEvent.click(within(rowFor('Default zoom')).getByRole('radio', { name: 'Month' }));
    await waitFor(() => expect(lastPatch()).toEqual({ timeline_zoom: 'month' }));
  });
});

describe('Date & Time', () => {
  it('working-days strip follows First day of week and toggles a day', async () => {
    openSheet('date-time', { week_start: 'sun' });
    const strip = await screen.findByRole('group', { name: 'Working days' });
    const days = within(strip).getAllByRole('button');
    expect(days.map((d) => d.dataset.day)).toEqual(['0', '1', '2', '3', '4', '5', '6']);
    expect(days[1]).toHaveAttribute('aria-pressed', 'true');
    expect(days[0]).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(days[1]!);
    await waitFor(() => expect(lastPatch()).toEqual({ working_days: [2, 3, 4, 5] }));
    await userEvent.click(days[0]!);
    await waitFor(() => expect(lastPatch()).toEqual({ working_days: [0, 2, 3, 4, 5] }));
  });

  it('the last working day cannot be turned off', async () => {
    const { fetch } = openSheet('date-time', { working_days: [3] });
    const strip = await screen.findByRole('group', { name: 'Working days' });
    const wed = within(strip).getAllByRole('button').find((d) => d.dataset.day === '3')!;
    await userEvent.click(wed);
    expect(fetch.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'PATCH')).toHaveLength(0);
  });

  it('the clock card shows the date and time in the chosen formats with the zone', async () => {
    openSheet('date-time', { date_format: 'YYYY-MM-DD', time_format: '24h' });
    const card = await screen.findByTestId('clock-card');
    expect(card).toHaveTextContent(/\d{4}-\d{2}-\d{2} · \d{2}:\d{2}/);
    expect(card).toHaveTextContent('Asia/Jerusalem');
  });

  it('time zone menu opens with search focused, current zone pinned, then "Use system time zone"', async () => {
    openSheet('date-time');
    await userEvent.click(within(await findRow('Time zone')).getByRole('button', { name: /Time zone/ }));
    const box = await screen.findByRole('searchbox', { name: 'Search time zones' });
    expect(box).toHaveFocus();
    const options = screen.getAllByRole('option');
    expect(options[0]).toHaveTextContent('Jerusalem');
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    expect(options[1]).toHaveTextContent('Use system time zone');
    await userEvent.type(box, 'berl');
    await userEvent.click(screen.getByRole('option', { name: /Berlin/ }));
    await waitFor(() => expect(lastPatch()).toEqual({ time_zone: 'Europe/Berlin' }));
  });

  it('Show non-working days saves show_weekends', async () => {
    openSheet('date-time');
    await userEvent.click(within(await findRow('Show non-working days')).getByRole('switch'));
    await waitFor(() => expect(lastPatch()).toEqual({ show_weekends: false }));
  });
});

describe('Tasks & Inbox', () => {
  it('Default task duration: presets 1/7/14 and a Custom stepper share default_task_days', async () => {
    openSheet('tasks');
    const group = await screen.findByRole('radiogroup', { name: 'Default task duration' });
    expect(within(group).getAllByRole('radio').map((r) => r.textContent)).toEqual(['1 day', '7 days', '14 days', 'Custom']);
    await userEvent.click(within(group).getByRole('radio', { name: '7 days' }));
    await waitFor(() => expect(lastPatch()).toEqual({ default_task_days: 7 }));
    await userEvent.click(within(group).getByRole('radio', { name: 'Custom' }));
    expect(within(group).getByRole('radio', { name: 'Custom' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(within(group).getByRole('button', { name: 'More days' }));
    await waitFor(() => expect(lastPatch()).toEqual({ default_task_days: 8 }));
    await userEvent.click(within(group).getByRole('button', { name: 'More days' }));
    await waitFor(() => expect(lastPatch()).toEqual({ default_task_days: 9 }));
  });

  it('the stepper stops at 1', async () => {
    openSheet('tasks', { default_task_days: 1 });
    const group = await screen.findByRole('radiogroup', { name: 'Default task duration' });
    expect(within(group).getByRole('button', { name: 'Fewer days' })).toBeDisabled();
  });

  it('a non-preset value selects Custom', async () => {
    openSheet('tasks', { default_task_days: 3 });
    const g2 = await screen.findByRole('radiogroup', { name: 'Default task duration' });
    expect(within(g2).getByRole('radio', { name: 'Custom' })).toHaveAttribute('aria-checked', 'true');
    expect(within(g2).getByRole('spinbutton', { name: 'Custom duration in days' })).toHaveValue(3);
  });

  it('typing a custom number saves it on Enter, clamped to 1–365', async () => {
    openSheet('tasks', { default_task_days: 3 });
    const input = await screen.findByRole('spinbutton', { name: 'Custom duration in days' });
    await userEvent.clear(input);
    await userEvent.type(input, '500{Enter}');
    await waitFor(() => expect(lastPatch()).toEqual({ default_task_days: 365 }));
  });

  it('Show rescheduled tasks on Home from saves rescheduled_days; Remove completed Inbox items saves inbox_clear_days', async () => {
    openSheet('tasks');
    await userEvent.click(within(await findRow('Show rescheduled tasks on Home from')).getByRole('radio', { name: 'Last 30 days' }));
    await waitFor(() => expect(lastPatch()).toEqual({ rescheduled_days: 30 }));
    await userEvent.click(within(rowFor('Remove completed Inbox items')).getByRole('radio', { name: 'After 7 days' }));
    await waitFor(() => expect(lastPatch()).toEqual({ inbox_clear_days: 7 }));
  });
});
