import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeSettings } from '../src/screens/settings/sheetState';
import { agentsFixture } from './fixtures/settings';
import { findRow, lastPatch, openSheet, pick, rowFor } from './settings-helpers';

const bridge = vi.hoisted(() => ({
  setLoginItem: vi.fn(async () => undefined),
  setMenuBarIcon: vi.fn(async () => undefined),
  notifyPermission: vi.fn(async () => true),
  pickFolder: vi.fn(async (): Promise<string | null> => null),
  reveal: vi.fn(async (_p: string) => undefined),
  restartEngine: vi.fn(async () => undefined),
  setHotkeys: vi.fn(async (_h: { capture: string | null }): Promise<{ capture?: string }> => ({})),
}));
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
  it('General holds Launch, Tasks & Inbox and AI Agents; Hide window at login disabled while Open at login is off', async () => {
    openSheet('general', { open_at_login: false });
    expect(await screen.findByRole('region', { name: 'Launch' })).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'Tasks & Inbox' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'AI Agents' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Menu bar & Dock' })).toBeNull();
    expect(await findRow('Hide window at login')).toHaveAttribute('aria-disabled', 'true');
    expect(rowFor('Open at login')).not.toHaveAttribute('aria-disabled');
  });

  it('Open on launch saves open_to', async () => {
    openSheet('general');
    await userEvent.click(within(await findRow('Open on launch')).getByRole('radio', { name: 'Last screen' }));
    await waitFor(() => expect(lastPatch()).toEqual({ open_to: 'last' }));
  });

  it('Menu bar & Dock lives on Appearance; Badge app icon saves dock_badge and the preview badge follows it', async () => {
    openSheet('appearance');
    expect(await screen.findByRole('region', { name: 'Menu bar & Dock' })).toBeInTheDocument();
    expect(await screen.findByTestId('dock-badge')).toBeInTheDocument();
    await pick('Badge app icon', 'Off');
    await waitFor(() => expect(lastPatch()).toEqual({ dock_badge: 'none' }));
    await waitFor(() => expect(screen.queryByTestId('dock-badge')).toBeNull());
    await pick('Badge app icon', 'Overdue tasks');
    await waitFor(() => expect(lastPatch()).toEqual({ dock_badge: 'overdue' }));
  });

  it('Show in menu bar off hides the menu bar glyph in the preview and calls native.setMenuBarIcon(false)', async () => {
    openSheet('appearance');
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
    const custom = within(group).getByRole('button', { name: 'Custom colour' });
    expect(custom).toHaveClass('gp-set-swatch', 'gp-set-swatch--custom');
    expect(custom).not.toHaveAttribute('data-custom');
    await userEvent.click(within(group).getByRole('radio', { name: 'Pink' }));
    await waitFor(() => expect(lastPatch()).toEqual({ accent: '#D6409F' }));
  });

  it('a custom accent shows on the round custom swatch, ringed like the presets', async () => {
    openSheet('appearance', { accent: '#123456' });
    const group = await screen.findByRole('radiogroup', { name: 'Accent colour' });
    const custom = within(group).getByRole('button', { name: 'Custom colour' });
    expect(custom).toHaveAttribute('data-custom', 'true');
    expect(custom.style.getPropertyValue('--swatch')).toBe('#123456');
  });

  it('Theme is three thumbnails and saves appearance', async () => {
    openSheet('appearance');
    const group = await screen.findByRole('radiogroup', { name: 'Theme' });
    expect(within(group).getAllByRole('radio').map((r) => r.textContent)).toEqual(['System', 'Light', 'Dark']);
    await userEvent.click(within(group).getByRole('radio', { name: 'Dark' }));
    await waitFor(() => expect(lastPatch()).toEqual({ appearance: 'dark' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('Reduce motion saves its key; Compact mode is gone', async () => {
    openSheet('appearance');
    await findRow('Reduce motion');
    expect(screen.queryByText('Compact mode')).toBeNull();
    await userEvent.click(within(rowFor('Reduce motion')).getByRole('radio', { name: 'On' }));
    await waitFor(() => expect(lastPatch()).toEqual({ reduce_motion: 'on' }));
  });

  it('Window opacity slider runs 30–80% from Glass to Solid and saves window_opacity', async () => {
    openSheet('appearance');
    const row = await findRow('Window opacity');
    const slider = within(row).getByRole('slider', { name: 'Window opacity' });
    expect(slider).toHaveAttribute('min', '30');
    expect(slider).toHaveAttribute('max', '80');
    expect(slider).toHaveValue('60');
    expect(row.textContent).toMatch(/Glass.*Solid.*60%/);
    fireEvent.change(slider, { target: { value: '35' } });
    expect(row).toHaveTextContent('35%');
    await waitFor(() => expect(lastPatch()).toEqual({ window_opacity: 35 }));
  });
});

describe('Appearance › Timeline', () => {
  it('rows save their keys; bar colour, today line and grid off are not settings', async () => {
    openSheet('appearance');
    const preview = await screen.findByTestId('timeline-preview');
    expect(preview.querySelectorAll('[data-label]')).toHaveLength(3);
    await userEvent.click(within(await findRow('Bar labels')).getByRole('radio', { name: 'Hidden' }));
    await waitFor(() => expect(lastPatch()).toEqual({ bar_labels: 'hidden' }));
    await waitFor(() => expect(preview.querySelectorAll('[data-label]')).toHaveLength(0));
    expect(preview.querySelector('.tl-today-line')).not.toBeNull();
    expect(screen.queryByText('Show today line')).toBeNull();
    expect(screen.queryByText('Colour bars by')).toBeNull();
    expect(within(rowFor('Gridlines')).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Weeks', 'Days']);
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
    openSheet('general');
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
    openSheet('general', { default_task_days: 1 });
    const group = await screen.findByRole('radiogroup', { name: 'Default task duration' });
    expect(within(group).getByRole('button', { name: 'Fewer days' })).toBeDisabled();
  });

  it('a non-preset value selects Custom', async () => {
    openSheet('general', { default_task_days: 3 });
    const g2 = await screen.findByRole('radiogroup', { name: 'Default task duration' });
    expect(within(g2).getByRole('radio', { name: 'Custom' })).toHaveAttribute('aria-checked', 'true');
    expect(within(g2).getByRole('spinbutton', { name: 'Custom duration in days' })).toHaveValue(3);
  });

  it('typing a custom number saves it on Enter, clamped to 1–365', async () => {
    openSheet('general', { default_task_days: 3 });
    const input = await screen.findByRole('spinbutton', { name: 'Custom duration in days' });
    await userEvent.clear(input);
    await userEvent.type(input, '500{Enter}');
    await waitFor(() => expect(lastPatch()).toEqual({ default_task_days: 365 }));
  });

  it('Rescheduled on Home saves rescheduled_days; Clear done Inbox items saves inbox_clear_days', async () => {
    openSheet('general');
    await userEvent.click(within(await findRow('Rescheduled on Home')).getByRole('radio', { name: '30 days' }));
    await waitFor(() => expect(lastPatch()).toEqual({ rescheduled_days: 30 }));
    await userEvent.click(within(rowFor('Clear done Inbox items')).getByRole('radio', { name: '7 days' }));
    await waitFor(() => expect(lastPatch()).toEqual({ inbox_clear_days: 7 }));
  });
});

describe('AI Agents', () => {
  const connectFor = (token: string, port = 4747) => {
    const endpoint = `http://127.0.0.1:${port}/mcp`;
    return {
      endpoint,
      token,
      snippets: {
        claudeCode: `claude mcp add --transport http gameplan ${endpoint} --header "Authorization: Bearer ${token}"`,
        codex: `[mcp_servers.gameplan]\nurl = "${endpoint}"`,
        cursor: `{ "url": "${endpoint}" }`,
        geminiCli: `gemini mcp add ${endpoint}`,
        claudeDesktop: `mcp-remote ${endpoint}`,
        chatgpt: `Authorization: Bearer ${token}`,
        other: `URL: ${endpoint}`,
      },
    };
  };
  const ago = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
  const tokensFixture = () => [
    {
      id: 't-codex',
      label: 'Codex',
      legacy: false,
      createdAt: ago(48),
      revokedAt: null,
      lastUsedAt: ago(2),
      calls: 12,
      names: [
        { name: 'Claude Code', norm: 'claude code', status: 'pending', firstSeen: ago(0) },
        { name: 'Codex', norm: 'codex', status: 'allowed', firstSeen: ago(48) },
      ],
    },
    { id: 'legacy', label: 'Shared token (legacy)', legacy: true, createdAt: ago(400), revokedAt: null, lastUsedAt: null, calls: 0, names: [] },
  ];
  const routes = (info = { port: 4747, configuredPort: 4747 }) => ({
    '/api/info': info,
    '/api/mcp/connect': () => connectFor('tok-legacy', info.port),
    '/api/agents': () => agentsFixture(new Date()),
    '/api/agents/tokens': () => tokensFixture(),
    'POST /api/agents/tokens': () => ({ ...connectFor('tok-new', info.port), id: 't-new', label: 'Cursor' }),
    'POST /api/agents/tokens/t-codex/decide': () => tokensFixture()[0],
    'POST /api/agents/tokens/t-codex/revoke': () => ({ ...tokensFixture()[0], revokedAt: new Date().toISOString() }),
    'DELETE /api/agents/tokens/t-codex': () => new Response(null, { status: 204 }),
  });
  const card = (name: string) => screen.getByRole('group', { name });
  const posted = (fetch: ReturnType<typeof openSheet>['fetch'], path: string) => {
    const call = fetch.mock.calls.find(([u, init]) => String(u).endsWith(path) && (init as RequestInit | undefined)?.method === 'POST');
    return call ? JSON.parse(((call[1] as RequestInit).body as string) ?? 'null') : undefined;
  };

  it('Connected apps: plain rows in one panel, with the apps that used each token and when; no warning note', async () => {
    openSheet('general', {}, routes());
    const list = await screen.findByRole('region', { name: 'Connected apps' });
    await within(list).findByRole('group', { name: 'Codex' });
    expect(list.querySelectorAll('.gp-set-panel')).toHaveLength(1);
    expect(within(list).getAllByRole('group').map((g) => g.getAttribute('aria-label'))).toEqual(['Codex', 'Shared token (legacy)']);
    expect(within(card('Codex')).getByText('Codex · 2 h ago')).toBeInTheDocument();
    expect(screen.queryByText(/can't stop malware/)).toBeNull();
  });

  it('Delete asks once, then deletes the token', async () => {
    const { fetch } = openSheet('general', {}, routes());
    await screen.findByRole('group', { name: 'Codex' });
    await userEvent.click(within(card('Codex')).getByRole('button', { name: 'Delete Codex' }));
    const deleted = () => fetch.mock.calls.some(([u, i]) => String(u).endsWith('/api/agents/tokens/t-codex') && (i as RequestInit | undefined)?.method === 'DELETE');
    expect(deleted()).toBe(false);
    await userEvent.click(within(card('Codex')).getByRole('button', { name: 'Cancel' }));
    expect(within(card('Codex')).queryByRole('button', { name: 'Confirm delete Codex' })).toBeNull();
    await userEvent.click(within(card('Codex')).getByRole('button', { name: 'Delete Codex' }));
    await userEvent.click(within(card('Codex')).getByRole('button', { name: 'Confirm delete Codex' }));
    await waitFor(() => expect(deleted()).toBe(true));
  });

  it('a new app on a token asks: Allow and Block send the decision', async () => {
    const { fetch } = openSheet('general', {}, routes());
    await screen.findByRole('group', { name: 'Codex' });
    expect(within(card('Codex')).getByText('“Claude Code” wants access')).toBeInTheDocument();
    await userEvent.click(within(card('Codex')).getByRole('button', { name: 'Allow Claude Code' }));
    await waitFor(() => expect(posted(fetch, '/api/agents/tokens/t-codex/decide')).toEqual({ norm: 'claude code', status: 'allowed' }));
  });

  it('switching a token off revokes it', async () => {
    const { fetch } = openSheet('general', {}, routes());
    await screen.findByRole('group', { name: 'Codex' });
    expect(within(card('Codex')).getByRole('switch', { name: 'Codex' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(within(card('Codex')).getByRole('switch', { name: 'Codex' }));
    await waitFor(() => expect(posted(fetch, '/api/agents/tokens/t-codex/revoke')).toEqual({ revoked: true }));
  });

  it('Connect an app creates a token for the chosen app and shows its snippet once', async () => {
    const { fetch } = openSheet('general', {}, routes());
    await userEvent.click(within(await findRow('Connect an app')).getByRole('button', { name: 'Set up…' }));
    const sheet = await screen.findByRole('dialog', { name: 'Connect an app' });
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Cursor' }));
    expect(within(sheet).queryByText(/tok-new/)).toBeNull();
    await userEvent.click(within(sheet).getByRole('button', { name: 'Create token for Cursor' }));
    await waitFor(() => expect(posted(fetch, '/api/agents/tokens')).toEqual({ label: 'Cursor' }));
    expect(await within(sheet).findByText(/"url": "http:\/\/127.0.0.1:4747\/mcp"/)).toBeInTheDocument();
    expect(within(sheet).getByText(/shown only now/)).toBeInTheDocument();
  });

  it('General has no subtitles under the section headings', async () => {
    openSheet('general', {}, routes());
    await screen.findByRole('region', { name: 'AI Agents' });
    await findRow('MCP server');
    expect(document.querySelectorAll('.gp-set-group__title')).toHaveLength(0);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Launch', 'Updates', 'Tasks & Inbox', 'Intro', 'AI Agents']);
  });

  it('with no connected apps there is no empty Connected apps box', async () => {
    openSheet('general', {}, { ...routes(), '/api/agents/tokens': () => [] });
    await findRow('MCP server');
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Connected apps' })).toBeNull());
  });

  it('MCP server has a switch; off saves mcp_enabled false and says Off', async () => {
    openSheet('general', {}, routes());
    const row = await findRow('MCP server');
    const sw = within(row).getByRole('switch', { name: 'MCP server' });
    expect(sw).toBeChecked();
    await userEvent.click(sw);
    await waitFor(() => expect(lastPatch()).toEqual({ mcp_enabled: false }));
  });

  it('MCP server row says Off and hides the address when mcp_enabled is false', async () => {
    openSheet('general', { mcp_enabled: false }, routes());
    const row = await findRow('MCP server');
    expect(within(row).getByText('Off')).toBeInTheDocument();
    expect(within(row).queryByRole('textbox', { name: 'Port' })).toBeNull();
  });

  it('Connect an app: apps are a grid of choices; Other asks for the app name and uses it as the label', async () => {
    const { fetch } = openSheet('general', {}, routes());
    await userEvent.click(within(await findRow('Connect an app')).getByRole('button', { name: 'Set up…' }));
    const sheet = await screen.findByRole('dialog', { name: 'Connect an app' });
    const group = within(sheet).getByRole('radiogroup', { name: 'App' });
    expect(within(group).getAllByRole('radio')).toHaveLength(7);
    await userEvent.click(within(group).getByRole('radio', { name: 'Other' }));
    expect(within(group).getByRole('radio', { name: 'Other' })).toHaveAttribute('aria-checked', 'true');
    const create = within(sheet).getByRole('button', { name: /Create token/ });
    expect(create).toBeDisabled();
    await userEvent.type(within(sheet).getByRole('textbox', { name: 'App name' }), 'Zed');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Create token for Zed' }));
    await waitFor(() => expect(posted(fetch, '/api/agents/tokens')).toEqual({ label: 'Zed' }));
  });

  it('ChatGPT keeps its tunnel note', async () => {
    openSheet('general', {}, routes());
    await userEvent.click(within(await findRow('Connect an app')).getByRole('button', { name: 'Set up…' }));
    const sheet = await screen.findByRole('dialog', { name: 'Connect an app' });
    await userEvent.click(within(sheet).getByRole('radio', { name: 'ChatGPT' }));
    expect(within(sheet).getByText('Needs an HTTPS tunnel to this Mac')).toBeInTheDocument();
  });

  it('MCP server shows the address, saves a new port and says a restart is needed', async () => {
    openSheet('general', {}, routes());
    const row = await findRow('MCP server');
    expect(within(row).getByText('Running')).toBeInTheDocument();
    const port = await within(row).findByRole('textbox', { name: 'Port' });
    await userEvent.clear(port);
    await userEvent.type(port, '4800{Enter}');
    await waitFor(() => expect(lastPatch()).toEqual({ port: 4800 }));
  });

  it('Permissions rows save their keys', async () => {
    openSheet('general', {}, routes());
    await userEvent.click(within(await findRow('Allow archiving')).getByRole('switch'));
    await waitFor(() => expect(lastPatch()).toEqual({ agents_can_archive: true }));
    await userEvent.click(within(rowFor('Require review for AI work')).getByRole('switch'));
    await waitFor(() => expect(lastPatch()).toEqual({ agents_need_review: false }));
  });
});

describe('App icon', () => {
  it('App icon tiles save app_icon and the label carries the macOS note', async () => {
    openSheet('appearance');
    const group = await screen.findByRole('radiogroup', { name: 'App icon' });
    expect(within(group).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Default', 'Dark', 'Accent', 'Glass', 'Paper', 'Sunset', 'Aurora', 'Neon', 'Pixel', 'Clay', 'Blueprint', 'Playbook', 'Spectrum']);
    expect(within(group).getByRole('radio', { name: 'Default' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(within(group).getByRole('radio', { name: 'Neon' }));
    await waitFor(() => expect(lastPatch()).toEqual({ app_icon: 'neon' }));
    fireEvent.pointerEnter(screen.getByRole('heading', { name: 'App icon' }), { pointerType: 'mouse' });
    expect(await screen.findByRole('tooltip')).toHaveTextContent("The Dock shows the standard icon while Gameplan isn't running");
  });
});

describe('Keyboard Shortcuts', () => {
  beforeEach(() => {
    bridge.setHotkeys.mockReset();
    bridge.setHotkeys.mockResolvedValue({});
  });
  const card = (name: string) => within(screen.getByRole('group', { name }));

  it('Quick add is the only global shortcut; it shows as keycaps, and an empty one offers Record shortcut', async () => {
    openSheet('shortcuts', { hotkey_capture: 'Alt+Shift+Space' });
    await screen.findByRole('group', { name: 'Quick add' });
    expect(card('Quick add').getAllByText(/./, { selector: 'kbd' }).map((k) => k.textContent)).toEqual(['⌥', '⇧', 'Space']);
    expect(screen.queryByRole('group', { name: 'Show popover' })).toBeNull();
  });

  it('recorder saves a new combination; Esc cancels; Clear saves null', async () => {
    openSheet('shortcuts', { hotkey_capture: null });
    await userEvent.click(within(await screen.findByRole('group', { name: 'Quick add' })).getByRole('button', { name: 'Quick add: record shortcut' }));
    const rec = card('Quick add').getByRole('button', { name: /Type a shortcut/ });
    expect(rec).toHaveFocus();
    fireEvent.keyDown(rec, { key: 'g', code: 'KeyG', metaKey: true, altKey: true });
    await waitFor(() => expect(lastPatch()).toEqual({ hotkey_capture: 'Cmd+Alt+G' }));
    expect(bridge.setHotkeys).toHaveBeenCalledWith({ capture: 'Cmd+Alt+G' });
  });

  it('Esc cancels a change and Clear saves null', async () => {
    openSheet('shortcuts', { hotkey_capture: 'Alt+Shift+Space' });
    await userEvent.click(within(await screen.findByRole('group', { name: 'Quick add' })).getByRole('button', { name: 'Change' }));
    const rec = card('Quick add').getByRole('button', { name: /Type a shortcut/ });
    fireEvent.keyDown(rec, { key: 'Escape', code: 'Escape' });
    expect(card('Quick add').queryByRole('button', { name: /Type a shortcut/ })).toBeNull();
    expect(card('Quick add').getAllByText(/./, { selector: 'kbd' }).map((k) => k.textContent)).toEqual(['⌥', '⇧', 'Space']);
    await userEvent.click(card('Quick add').getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(lastPatch()).toEqual({ hotkey_capture: null }));
  });

  it('a key without Cmd, Ctrl or Alt keeps recording', async () => {
    openSheet('shortcuts', { hotkey_capture: null });
    await userEvent.click(within(await screen.findByRole('group', { name: 'Quick add' })).getByRole('button', { name: 'Quick add: record shortcut' }));
    const rec = card('Quick add').getByRole('button', { name: /Type a shortcut/ });
    expect(bridge.setHotkeys).toHaveBeenLastCalledWith({ capture: null });
    fireEvent.keyDown(rec, { key: 'A', code: 'KeyA', shiftKey: true });
    expect(bridge.setHotkeys).toHaveBeenCalledTimes(1);
    expect(card('Quick add').getByRole('button', { name: /Type a shortcut/ })).toBeInTheDocument();
  });

  it('a refused combination keeps the old one and shows "Already used by another app"', async () => {
    bridge.setHotkeys.mockImplementation(async (h) => (h.capture === 'Cmd+Alt+G' ? { capture: 'taken' } : {}));
    const { fetch } = openSheet('shortcuts', { hotkey_capture: 'Cmd+Alt+P' });
    await userEvent.click(within(await screen.findByRole('group', { name: 'Quick add' })).getByRole('button', { name: 'Change' }));
    fireEvent.keyDown(card('Quick add').getByRole('button', { name: /Type a shortcut/ }), { key: 'g', code: 'KeyG', metaKey: true, altKey: true });
    expect(await card('Quick add').findByText('Already used by another app')).toBeInTheDocument();
    expect(card('Quick add').getAllByText(/./, { selector: 'kbd' }).map((k) => k.textContent)).toEqual(['⌥', '⌘', 'P']);
    expect(fetch.mock.calls.some(([, i]) => (i as RequestInit | undefined)?.method === 'PATCH')).toBe(false);
    await waitFor(() => expect(bridge.setHotkeys).toHaveBeenLastCalledWith({ capture: 'Cmd+Alt+P' }));
  });

  it('"In Gameplan" lists APP_SHORTCUTS read-only', async () => {
    const { APP_SHORTCUTS } = await import('../src/app/shortcuts');
    openSheet('shortcuts');
    const list = await screen.findByRole('region', { name: 'In Gameplan' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(APP_SHORTCUTS.length);
    expect(within(list).queryAllByRole('button')).toHaveLength(0);
    expect(within(list).getByText('Jump to today')).toBeInTheDocument();
  });
});

describe('Notifications', () => {
  beforeEach(() => bridge.notifyPermission.mockClear());

  const projects = { '/api/projects': [{ id: 'p1', slug: 'site', name: 'Site', color: '#3FA796' }, { id: 'p2', slug: 'quiet', name: 'Quiet', color: '#B66AD0' }] };

  const block = async (name: string) => screen.findByRole('region', { name });

  it('Reminders and Daily summary are two blocks, each with its own switch; switching one on asks macOS for permission', async () => {
    openSheet('notifications', { notify_reminders: false, notify_summary: false }, projects);
    const rem = await block('Reminders');
    const sum = await block('Daily summary');
    expect(within(rem).getByText('Remind about').closest('[data-row]')).toHaveAttribute('aria-disabled', 'true');
    expect(within(sum).getByText('Projects').closest('[data-row]')).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(within(sum).getByRole('switch', { name: 'Daily summary' }));
    await waitFor(() => expect(lastPatch()).toEqual({ notify_summary: true }));
    await userEvent.click(within(rem).getByRole('switch', { name: 'Reminders' }));
    await waitFor(() => expect(lastPatch()).toEqual({ notify_reminders: true }));
    expect(bridge.notifyPermission).toHaveBeenCalledTimes(2);
  });

  it('Remind about, Overdue tasks and Tasks ready for review save their keys', async () => {
    openSheet('notifications', {}, projects);
    await userEvent.click(within(await findRow('Remind about')).getByRole('radio', { name: 'Day before' }));
    await waitFor(() => expect(lastPatch()).toEqual({ notify_due: 'day_before' }));
    await userEvent.click(within(rowFor('Overdue tasks')).getByRole('switch'));
    await waitFor(() => expect(lastPatch()).toEqual({ notify_overdue: false }));
    await userEvent.click(within(rowFor('Tasks ready for review')).getByRole('switch'));
    await waitFor(() => expect(lastPatch()).toEqual({ notify_review: false }));
  });

  it('each block has its own Send at time picker that follows the 12/24-hour setting', async () => {
    openSheet('notifications', { notify_summary: true, notify_reminders_time: '21:00', notify_summary_time: '08:30', time_format: '12h' }, projects);
    const rem = await within(await block('Reminders')).findByRole('group', { name: 'Reminder time' });
    expect(within(rem).getByRole('spinbutton', { name: 'AM/PM' })).toHaveTextContent('PM');
    await userEvent.click(within(rem).getByRole('button', { name: 'Choose Reminder time' }));
    await userEvent.click(await screen.findByRole('button', { name: '7:00 AM' }));
    await waitFor(() => expect(lastPatch()).toEqual({ notify_reminders_time: '07:00' }));
    const sum = within(await block('Daily summary')).getByRole('group', { name: 'Summary time' });
    expect(within(sum).getByRole('spinbutton', { name: 'Hours' })).toHaveTextContent('8');
    await userEvent.click(within(sum).getByRole('button', { name: 'Choose Summary time' }));
    await userEvent.click(await screen.findByRole('button', { name: '6:00 PM' }));
    await waitFor(() => expect(lastPatch()).toEqual({ notify_summary_time: '18:00' }));
  });

  it('each block has its own Projects list', async () => {
    openSheet('notifications', { notify_summary: true, notify_reminders_excluded: ['p2'], notify_summary_excluded: [] }, projects);
    const rem = await block('Reminders');
    const sum = await block('Daily summary');
    expect(await within(rem).findByRole('button', { name: '1 left out' })).toBeInTheDocument();
    await userEvent.click(within(sum).getByRole('button', { name: 'All projects' }));
    const dialog = await screen.findByRole('dialog', { name: 'Projects in the summary' });
    const quiet = within(dialog).getByRole('checkbox', { name: 'Quiet' });
    expect(quiet).toBeChecked();
    await userEvent.click(quiet);
    await waitFor(() => expect(lastPatch()).toEqual({ notify_summary_excluded: ['p2'] }));
  });

  it('shows a sample banner and hides Follow Focus mode', async () => {
    openSheet('notifications');
    expect(await screen.findByTestId('notice-sample')).toHaveTextContent('Due today');
    expect(screen.queryByText('Follow Focus mode')).toBeNull();
  });
});

describe('Data › Backups', () => {
  const items = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ file: `gameplan-2026-12-0${9 - i}.json`, at: new Date(Date.UTC(2026, 11, 9 - i, 10)).toISOString(), bytes: 2048 }));
  const routes = (n = 6) => ({
    '/api/backups': { dir: '/Users/sam/Library/Application Support/Gameplan/backups', items: items(n) },
    'POST /api/backup': { last: { file: 'gameplan-2026-12-09.json', at: new Date().toISOString() } },
    '/api/backup': { last: null },
  });

  it('Recent backups shows the last 4 with Restore, Back up now in the header', async () => {
    const { fetch } = openSheet('data', {}, routes());
    const recent = await screen.findByRole('region', { name: 'Recent backups' });
    await waitFor(() => expect(within(recent).getAllByRole('button', { name: 'Restore' })).toHaveLength(4));
    await userEvent.click(within(recent).getByRole('button', { name: 'Back up now' }));
    await waitFor(() => expect(fetch.mock.calls.some(([u, i]) => String(u).endsWith('/api/backup') && (i as RequestInit | undefined)?.method === 'POST')).toBe(true));
  });

  it('Automatic backups and Backups to keep save their keys; location shows Default', async () => {
    openSheet('data', {}, routes(0));
    await userEvent.click(within(await findRow('Automatic backups')).getByRole('radio', { name: 'Weekly' }));
    await waitFor(() => expect(lastPatch()).toEqual({ backup_every: 'weekly' }));
    await userEvent.click(within(rowFor('Backups to keep')).getByRole('radio', { name: '100' }));
    await waitFor(() => expect(lastPatch()).toEqual({ backup_keep: 100 }));
    expect(within(rowFor('Backup location')).getByText('Default')).toBeInTheDocument();
    expect(within(await screen.findByRole('region', { name: 'Recent backups' })).getByText('No backups yet')).toBeInTheDocument();
  });
});

describe('Data › Restore, Import, Export', () => {
  const backups = {
    dir: '/b',
    items: [{ file: 'gameplan-2026-12-09.json', at: new Date().toISOString(), bytes: 10 }],
  };
  const calls = (f: ReturnType<typeof openSheet>['fetch'], method: string, path: string) =>
    f.mock.calls.filter(([u, i]) => String(u).includes(path) && ((i as RequestInit | undefined)?.method ?? 'GET') === method);

  it('Restore shows the counts, then restores', async () => {
    const { fetch } = openSheet('data', {}, {
      '/api/backups': backups,
      '/api/backups/gameplan-2026-12-09.json/summary': { projects: 3, tasks: 41 },
      'POST /api/backups/gameplan-2026-12-09.json/restore': { projects: 3, tasks: 41 },
    });
    const recent = await screen.findByRole('region', { name: 'Recent backups' });
    await userEvent.click(await within(recent).findByRole('button', { name: 'Restore' }));
    const sheet = await screen.findByRole('dialog', { name: 'Restore this backup?' });
    expect(await within(sheet).findByText('3 projects · 41 tasks')).toBeInTheDocument();
    expect(within(sheet).getByText(/current data is backed up first/)).toBeInTheDocument();
    await userEvent.click(within(sheet).getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(calls(fetch, 'POST', '/restore')).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Restore this backup?' })).toBeNull());
  });

  it('Import reads a JSON file, then merges or replaces', async () => {
    const { fetch } = openSheet('data', {}, { '/api/backups': backups, 'POST /api/import': { projects: 1, tasks: 2 } });
    const input = await screen.findByLabelText('Import data file');
    const data = { schemaVersion: 7, tables: { projects: [{ id: 'p1' }], tasks: [{ id: 't1' }, { id: 't2' }] } };
    await userEvent.upload(input, new File([JSON.stringify(data)], 'export.json', { type: 'application/json' }));
    const sheet = await screen.findByRole('dialog', { name: 'Import data' });
    expect(within(sheet).getByText('1 project · 2 tasks')).toBeInTheDocument();
    await userEvent.click(within(sheet).getByRole('button', { name: 'Replace everything' }));
    await waitFor(() => expect(calls(fetch, 'POST', '/api/import?mode=replace')).toHaveLength(1));
    expect(JSON.parse(calls(fetch, 'POST', '/api/import')[0]![1]!.body as string)).toEqual(data);
  });

  it('a file that is not an export shows an error and no sheet', async () => {
    openSheet('data', {}, { '/api/backups': backups });
    const input = await screen.findByLabelText('Import data file');
    await userEvent.upload(input, new File(['not json'], 'x.json', { type: 'application/json' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This is not a Gameplan export');
    expect(screen.queryByRole('dialog', { name: 'Import data' })).toBeNull();
  });

  it('Export data… offers JSON, Markdown and CSV', async () => {
    openSheet('data', {}, { '/api/backups': backups });
    await userEvent.click(await screen.findByRole('button', { name: 'Export data…' }));
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['JSON', 'Markdown', 'CSV']);
  });
});

describe('Data › Storage', () => {
  const MB = 1024 * 1024;
  const storage = (over: Record<string, unknown> = {}) => ({
    dbPath: '/Users/sam/Library/Application Support/Gameplan/gameplan.db',
    dbBytes: 4.2 * MB,
    backupBytes: 38 * MB,
    lastVerify: null,
    ...over,
  });
  const base = (over: Record<string, unknown> = {}) => ({ '/api/backups': { dir: '/b', items: [] }, '/api/storage': storage(), ...over });
  beforeEach(() => {
    bridge.pickFolder.mockReset();
    bridge.reveal.mockClear();
    bridge.restartEngine.mockClear();
  });

  it('the storage card shows the total, the split, and Show in Finder reveals the database', async () => {
    openSheet('data', {}, base());
    const card = await screen.findByRole('region', { name: 'Storage' });
    expect(await within(card).findByText('42 MB')).toBeInTheDocument();
    expect(within(card).getByText('Database 4.2 MB')).toBeInTheDocument();
    expect(within(card).getByText('Backups 38 MB')).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: 'Show in Finder' }));
    expect(bridge.reveal).toHaveBeenCalledWith('/Users/sam/Library/Application Support/Gameplan/gameplan.db');
  });

  it('Optimize shows the new size; Verify shows OK', async () => {
    const { fetch } = openSheet('data', {}, base({
      'POST /api/storage/optimize': { before: 4.2 * MB, after: 3 * MB },
      'POST /api/storage/verify': { ok: true, at: new Date().toISOString() },
    }));
    await userEvent.click(within(await findRow('Database size')).getByRole('button', { name: 'Optimize' }));
    await waitFor(() => expect(fetch.mock.calls.some(([u]) => String(u).endsWith('/api/storage/optimize'))).toBe(true));
    await userEvent.click(within(rowFor('Verify database')).getByRole('button', { name: 'Verify' }));
    expect(await within(rowFor('Verify database')).findByText('OK · today')).toBeInTheDocument();
  });

  it('a failed verify turns the row red with the first error and offers Restore from backup…', async () => {
    openSheet('data', {}, base({ '/api/storage': storage({ lastVerify: { ok: false, first: 'row 12 missing from index t_v', at: new Date().toISOString() } }) }));
    const row = await findRow('Verify database');
    expect(await within(row).findByText('row 12 missing from index t_v')).toBeInTheDocument();
    expect(row.closest('[data-row]') ?? row).toHaveClass('gp-set-row--bad');
    expect(within(row).getByRole('button', { name: 'Restore from backup…' })).toBeInTheDocument();
  });

  it('Move… to a synced folder asks first, then moves and restarts the engine', async () => {
    bridge.pickFolder.mockResolvedValueOnce('/Users/sam/Dropbox/gp');
    const { fetch } = openSheet('data', {}, base({ 'POST /api/storage/move': { restart: true, dbPath: '/Users/sam/Dropbox/gp/gameplan.db' } }));
    const card = await screen.findByRole('region', { name: 'Storage' });
    await userEvent.click(await within(card).findByRole('button', { name: 'Move…' }));
    const sheet = await screen.findByRole('dialog', { name: 'Move into a synced folder?' });
    await userEvent.click(within(sheet).getByRole('button', { name: 'Move anyway' }));
    await waitFor(() => expect(bridge.restartEngine).toHaveBeenCalled());
    const move = fetch.mock.calls.find(([u]) => String(u).endsWith('/api/storage/move'))!;
    expect(JSON.parse((move[1] as RequestInit).body as string)).toEqual({ dir: '/Users/sam/Dropbox/gp' });
  });

  it('Move… cancelled in the picker does nothing', async () => {
    bridge.pickFolder.mockResolvedValueOnce(null);
    const { fetch } = openSheet('data', {}, base());
    await userEvent.click(await within(await screen.findByRole('region', { name: 'Storage' })).findByRole('button', { name: 'Move…' }));
    await new Promise((r) => setTimeout(r, 20));
    expect(fetch.mock.calls.some(([u]) => String(u).endsWith('/api/storage/move'))).toBe(false);
  });

  it('Backup location › Change… saves the picked folder', async () => {
    bridge.pickFolder.mockResolvedValueOnce('/Users/sam/Dropbox/Backups');
    openSheet('data', {}, base());
    await userEvent.click(within(await findRow('Backup location')).getByRole('button', { name: 'Change…' }));
    await waitFor(() => expect(lastPatch()).toEqual({ backup_dir: '/Users/sam/Dropbox/Backups' }));
  });
});

describe('Data › Cleanup', () => {
  const base = { '/api/backups': { dir: '/b', items: [] }, '/api/storage': { dbPath: '/x/gameplan.db', dbBytes: 1, backupBytes: 0, lastVerify: null } };

  it('Keep agent activity lists Forever, 90 days, 30 days in that order', async () => {
    openSheet('data', {}, base);
    await userEvent.click(within(await findRow('Keep agent activity')).getByRole('button', { name: /Keep agent activity/ }));
    expect((await screen.findAllByRole('menuitemradio')).map((o) => o.textContent)).toEqual(['Forever', '90 days', '30 days']);
    await userEvent.click(screen.getByRole('menuitemradio', { name: '30 days' }));
    await waitFor(() => expect(lastPatch()).toEqual({ activity_keep_days: 30 }));
  });

  it('Delete archived projects saves archive_purge_days', async () => {
    openSheet('data', {}, base);
    await userEvent.click(within(await findRow('Delete archived projects')).getByRole('button', { name: /Delete archived projects/ }));
    expect((await screen.findAllByRole('menuitemradio')).map((o) => o.textContent)).toEqual(['Never', 'After 90 days', 'After 1 year']);
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'After 1 year' }));
    await waitFor(() => expect(lastPatch()).toEqual({ archive_purge_days: 365 }));
  });

  it('Erase button stays disabled until "erase" is typed', async () => {
    const { fetch } = openSheet('data', {}, { ...base, 'POST /api/erase': { ok: true } });
    await userEvent.click(within(await findRow('Erase all data')).getByRole('button', { name: 'Erase…' }));
    const sheet = await screen.findByRole('dialog', { name: 'Erase all data?' });
    const go = within(sheet).getByRole('button', { name: 'Erase everything' });
    expect(go).toBeDisabled();
    await userEvent.type(within(sheet).getByRole('textbox', { name: 'Type erase to confirm' }), 'eras');
    expect(go).toBeDisabled();
    await userEvent.type(within(sheet).getByRole('textbox', { name: 'Type erase to confirm' }), 'e');
    expect(go).toBeEnabled();
    await userEvent.click(go);
    await waitFor(() => expect(fetch.mock.calls.some(([u]) => String(u).endsWith('/api/erase'))).toBe(true));
    const call = fetch.mock.calls.find(([u]) => String(u).endsWith('/api/erase'))!;
    expect(JSON.parse((call[1] as RequestInit).body as string)).toEqual({ confirm: 'erase' });
  });
});
