import { describe, expect, it } from 'vitest';
import { assertAgentAllowed, DEFAULTS, getSettings } from '../src/domain/settings.js';
import { expectCode, setup, YOU } from './helpers.js';

describe('settings', () => {
  it('returns defaults', () => {
    const { db } = setup();
    expect(getSettings(db)).toEqual(DEFAULTS);
  });

  it('date and time settings: defaults, options, Saturday week start', () => {
    const { store, db } = setup();
    expect(getSettings(db)).toMatchObject({ week_start: 'mon', date_format: 'DD/MM/YYYY', time_format: '24h' });
    store.setSettings(YOU, { week_start: 'sat', date_format: 'YYYY-MM-DD', time_format: '12h' });
    expect(getSettings(db)).toMatchObject({ week_start: 'sat', date_format: 'YYYY-MM-DD', time_format: '12h' });
    for (const f of ['system', 'DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD', 'D MMM YYYY', 'DD.MM.YYYY']) store.setSettings(YOU, { date_format: f });
    store.setSettings(YOU, { time_format: 'system' });
    expectCode(() => store.setSettings(YOU, { date_format: 'YY/MM' }), 'invalid', 'date_format');
    expectCode(() => store.setSettings(YOU, { time_format: '13h' }), 'invalid', 'time_format');
    expectCode(() => store.setSettings(YOU, { week_start: 'fri' }), 'invalid', 'week_start');
  });

  it('validates and persists patches', () => {
    const { store, db } = setup();
    expectCode(() => store.setSettings(YOU, { time_zone: 'Mars/Base' }), 'invalid');
    expectCode(() => store.setSettings(YOU, { nope: 1 } as never), 'invalid', 'nope');
    expectCode(() => store.setSettings(YOU, { show_paused: 'yes' } as never), 'invalid');
    const s = store.setSettings(YOU, { time_zone: 'UTC', agents_can_archive: true });
    expect(s.time_zone).toBe('UTC');
    expect(getSettings(db).agents_can_archive).toBe(true);
  });

  it('today follows time_zone on the next call', () => {
    const { store } = setup('2026-11-25T23:30:00Z');
    expect(store.today()).toBe('2026-11-26');
    store.setSettings(YOU, { time_zone: 'UTC' });
    expect(store.today()).toBe('2026-11-25');
  });

  it('gates agents, never you', () => {
    expectCode(() => assertAgentAllowed(DEFAULTS, 'ai:x', 'archive'), 'forbidden', 'agents_can_archive');
    expect(() => assertAgentAllowed(DEFAULTS, 'you', 'archive')).not.toThrow();
    expectCode(() => assertAgentAllowed(DEFAULTS, 'ai:x', 'move_dates'), 'forbidden', 'agents_require_reason');
    expect(() => assertAgentAllowed(DEFAULTS, 'ai:x', 'move_dates', 'slipped')).not.toThrow();
    expectCode(() => assertAgentAllowed({ ...DEFAULTS, agents_can_create_projects: false }, 'ai:x', 'create_project'), 'forbidden', 'agents_can_create_projects');
  });

  it('new keys have the spec defaults', () => {
    const { db } = setup();
    expect(getSettings(db)).toMatchObject({ start_hidden: true, open_to: 'home', dock_badge: 'inbox', window_opacity: 60,
      working_days: [1, 2, 3, 4, 5], default_task_days: 1, hotkey_capture: 'Alt+Shift+Space', hotkey_popover: null,
      backup_every: 'daily', backup_keep: 30, backup_dir: null, agent_blocklist: [], activity_keep_days: 0 });
  });

  it('validates the new keys', () => {
    const { store } = setup();
    expectCode(() => store.setSettings(YOU, { working_days: [] }), 'invalid', 'working_days');
    expectCode(() => store.setSettings(YOU, { working_days: [1, 1] }), 'invalid', 'working_days');
    expectCode(() => store.setSettings(YOU, { working_days: [7] }), 'invalid', 'working_days');
    expectCode(() => store.setSettings(YOU, { notify_time: '24:00' }), 'invalid', 'notify_time');
    expectCode(() => store.setSettings(YOU, { hotkey_capture: 'Shift+A' }), 'invalid', 'hotkey_capture');
    expectCode(() => store.setSettings(YOU, { default_task_days: 0 }), 'invalid', 'default_task_days');
    expectCode(() => store.setSettings(YOU, { backup_keep: 20 }), 'invalid', 'backup_keep');
    expectCode(() => store.setSettings(YOU, { backup_dir: 'relative/dir' }), 'invalid', 'backup_dir');
    expectCode(() => store.setSettings(YOU, { agent_blocklist: [''] }), 'invalid', 'agent_blocklist');
    expectCode(() => store.setSettings(YOU, { open_to: 'nowhere' } as never), 'invalid', 'open_to');
    const s = store.setSettings(YOU, { working_days: [0, 6], hotkey_popover: 'Cmd+Alt+G', backup_dir: '/tmp/b', default_task_days: 3 });
    expect(s).toMatchObject({ working_days: [0, 6], hotkey_popover: 'Cmd+Alt+G', backup_dir: '/tmp/b', default_task_days: 3 });
    store.setSettings(YOU, { hotkey_capture: null });
  });

  it('compact mode, bar colour and the today-line toggle are gone; grid lines cannot be switched off', () => {
    const { store, db } = setup();
    for (const k of ['compact', 'bar_colour', 'today_line']) {
      expect(getSettings(db)).not.toHaveProperty(k);
      expectCode(() => store.setSettings(YOU, { [k]: true } as never), 'invalid', k);
    }
    expectCode(() => store.setSettings(YOU, { grid_lines: 'none' } as never), 'invalid', 'grid_lines');
    store.setSettings(YOU, { grid_lines: 'days' });
  });

  it('a stored value that is no longer valid falls back to the default', () => {
    const { db } = setup();
    db.prepare("INSERT OR REPLACE INTO settings (key, value_json) VALUES ('grid_lines', '\"none\"')").run();
    expect(getSettings(db).grid_lines).toBe('weeks');
  });

  it('window opacity runs 30..80 (default 60) and replaces transparency', () => {
    const { store, db } = setup();
    expect(getSettings(db).window_opacity).toBe(60);
    expect(getSettings(db)).not.toHaveProperty('transparency');
    expectCode(() => store.setSettings(YOU, { window_opacity: 25 }), 'invalid', 'window_opacity');
    expectCode(() => store.setSettings(YOU, { window_opacity: 85 }), 'invalid', 'window_opacity');
    expect(store.setSettings(YOU, { window_opacity: 30 }).window_opacity).toBe(30);
  });

  it('reminders and the summary share one switch, one time and a project exclusion list', () => {
    const { store, db } = setup();
    expect(getSettings(db)).toMatchObject({ notify_daily: true, notify_time: '09:00', notify_due: 'day', notify_excluded_projects: [] });
    for (const k of ['notify_digest', 'notify_digest_time', 'notify_due_time']) expect(getSettings(db)).not.toHaveProperty(k);
    expectCode(() => store.setSettings(YOU, { notify_due: 'off' } as never), 'invalid', 'notify_due');
    expectCode(() => store.setSettings(YOU, { notify_time: '9am' }), 'invalid', 'notify_time');
    expectCode(() => store.setSettings(YOU, { notify_excluded_projects: [1] as never }), 'invalid', 'notify_excluded_projects');
    expect(store.setSettings(YOU, { notify_excluded_projects: ['p1'] }).notify_excluded_projects).toEqual(['p1']);
  });

  it('text size is a whole-interface scale with 8 levels, default 100%', () => {
    const { store, db } = setup();
    expect(getSettings(db).ui_scale).toBe(100);
    expect(getSettings(db)).not.toHaveProperty('text_size');
    for (const v of [85, 90, 100, 110, 125, 140, 160, 180]) store.setSettings(YOU, { ui_scale: v });
    expectCode(() => store.setSettings(YOU, { ui_scale: 120 }), 'invalid', 'ui_scale');
  });

  it('app_icon accepts the new icon styles', () => {
    const { store } = setup();
    for (const v of ['glass', 'paper', 'sunset', 'aurora', 'neon', 'pixel', 'clay', 'blueprint', 'playbook', 'spectrum']) store.setSettings(YOU, { app_icon: v });
    expectCode(() => store.setSettings(YOU, { app_icon: 'rainbow' }), 'invalid', 'app_icon');
  });

  it('agents still cannot patch any setting', () => {
    const { store } = setup();
    expectCode(() => store.setSettings({ actor: 'ai:Codex' }, { agent_blocklist: [] }), 'forbidden');
  });
});
