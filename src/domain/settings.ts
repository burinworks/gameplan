import type { DatabaseSync } from 'node:sqlite';
import { isValidTimeZone } from '../clock.js';
import { GameplanError, isAgent } from './types.js';

export const DEFAULTS = {
  time_zone: 'Asia/Jerusalem',
  week_start: 'mon',
  date_format: 'DD/MM/YYYY',
  time_format: '24h',
  appearance: 'system',
  accent: '#2F6BF0',
  rescheduled_days: 14,
  show_weekends: true,
  open_at_login: true,
  menu_bar_icon: true,
  agents_require_reason: true,
  agents_need_review: true,
  agents_can_archive: false,
  agents_can_create_projects: true,
  port: 4747,
  mcp_enabled: true,
  mcp_token: null as string | null,
  start_hidden: true,
  open_to: 'home',
  dock_badge: 'inbox',
  reduce_motion: 'system',
  window_opacity: 60,
  bar_labels: 'inside',
  grid_lines: 'weeks',
  timeline_zoom: 'week',
  app_icon: 'default',
  notify_reminders: true,
  notify_reminders_time: '09:00',
  notify_due: 'day',
  notify_reminders_excluded: [] as string[],
  notify_summary: false,
  notify_summary_time: '08:30',
  notify_summary_excluded: [] as string[],
  notify_overdue: true,
  notify_review: true,
  notify_follow_focus: true,
  hotkey_capture: 'Alt+Shift+Space' as string | null,
  working_days: [1, 2, 3, 4, 5] as number[],
  default_task_days: 1,
  inbox_clear_days: 0,
  agent_blocklist: [] as string[],
  backup_every: 'daily',
  backup_keep: 30,
  backup_dir: null as string | null,
  archive_purge_days: 0,
  activity_keep_days: 0,
  auto_install_updates: true,
  beta_updates: false,
  onboarded_at: null as string | null,
  get_started_dismissed_at: null as string | null,
};

export type Settings = typeof DEFAULTS;
export type SettingsPatch = Partial<Settings>;
export type AgentAction = 'archive' | 'create_project' | 'move_dates';

const ENUMS: Partial<Record<keyof Settings, readonly string[]>> = {
  week_start: ['mon', 'sun', 'sat'],
  date_format: ['system', 'DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD', 'D MMM YYYY', 'DD.MM.YYYY'],
  time_format: ['system', '24h', '12h'],
  appearance: ['system', 'light', 'dark'],
  open_to: ['home', 'last', 'inbox'],
  dock_badge: ['none', 'inbox', 'overdue', 'review'],
  reduce_motion: ['system', 'on', 'off'],
  bar_labels: ['inside', 'beside', 'hidden'],
  grid_lines: ['weeks', 'days'],
  timeline_zoom: ['day', 'week', 'month'],
  app_icon: ['default', 'dark', 'accent', 'glass', 'paper', 'sunset', 'aurora', 'neon', 'pixel', 'clay', 'blueprint', 'playbook', 'spectrum'],
  notify_due: ['day', 'day_before'],
  backup_every: ['hourly', 'daily', 'weekly', 'off'],
};

const ACCELERATOR = /^(?:(?:Cmd|Ctrl|Alt|Shift)\+)+(?:[A-Z0-9]|F[1-9]|F1[0-2]|Space|Enter|Tab|Up|Down|Left|Right)$/;
const isInt = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const oneOf = (...ns: number[]) => (v: unknown) => (ns.includes(v as number) ? null : `must be one of ${ns.join(', ')}`);
const time = (v: unknown) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? null : 'must be a HH:MM time');
const hotkey = (v: unknown) =>
  v === null || (typeof v === 'string' && ACCELERATOR.test(v) && /(^|\+)(Cmd|Ctrl|Alt)\+/.test(v))
    ? null
    : 'must be null or a shortcut like Alt+Shift+Space with Cmd, Ctrl or Alt';

const isoTime = (v: unknown) =>
  v === null || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) && !Number.isNaN(Date.parse(v))) ? null : 'must be null or an ISO time';

const projectIds = (v: unknown) =>
  Array.isArray(v) && v.length <= 1000 && v.every((n) => typeof n === 'string' && n !== '') ? null : 'must be a list of project ids';

const VALIDATORS: Partial<Record<keyof Settings, (v: unknown) => string | null>> = {
  window_opacity: (v) => (isInt(v, 30, 80) ? null : 'must be an integer 30..80'),
  notify_reminders_time: time,
  notify_summary_time: time,
  notify_reminders_excluded: projectIds,
  notify_summary_excluded: projectIds,
  hotkey_capture: hotkey,
  working_days: (v) =>
    Array.isArray(v) && v.length > 0 && v.every((d) => isInt(d, 0, 6)) && new Set(v).size === v.length
      ? null
      : 'must be a non-empty list of unique days 0..6',
  default_task_days: (v) => (isInt(v, 1, 365) ? null : 'must be an integer 1..365'),
  inbox_clear_days: oneOf(0, 7, 30),
  agent_blocklist: (v) =>
    Array.isArray(v) && v.length <= 200 && v.every((n) => typeof n === 'string' && n.trim() !== '') ? null : 'must be a list of app names',
  backup_keep: oneOf(10, 30, 100),
  backup_dir: (v) => (v === null || (typeof v === 'string' && v.startsWith('/') && !v.includes('\0')) ? null : 'must be null or an absolute path'),
  archive_purge_days: oneOf(0, 90, 365),
  activity_keep_days: oneOf(0, 90, 30),
  onboarded_at: isoTime,
  get_started_dismissed_at: isoTime,
};

export function getSettings(db: DatabaseSync): Settings {
  const out: Record<string, unknown> = { ...DEFAULTS };
  for (const r of db.prepare('SELECT key, value_json FROM settings').all() as { key: string; value_json: string }[]) {
    if (!(r.key in DEFAULTS)) continue;
    try {
      const v: unknown = JSON.parse(r.value_json);
      if (r.key !== 'mcp_token') validateSettingsPatch({ [r.key]: v });
      out[r.key] = v;
    } catch {
    }
  }
  return out as Settings;
}

export function seedDefaultPort(db: DatabaseSync, value: string | undefined): void {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return;
  db.prepare('INSERT OR IGNORE INTO settings (key, value_json) VALUES (?, ?)').run('port', JSON.stringify(port));
}

export function validateSettingsPatch(patch: Record<string, unknown>): SettingsPatch {
  if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) throw new GameplanError('invalid', 'settings patch must be an object');
  for (const [key, value] of Object.entries(patch)) {
    if (!(key in DEFAULTS)) throw new GameplanError('invalid', `unknown setting "${key}" (valid: ${Object.keys(DEFAULTS).join(', ')})`);
    if (key === 'mcp_token') {
      if (value !== null && (typeof value !== 'string' || !/^\S{16,200}$/.test(value)))
        throw new GameplanError('invalid', 'setting "mcp_token" must be null or 16–200 characters without spaces');
      continue;
    }
    const check = VALIDATORS[key as keyof Settings];
    if (check) {
      const err = check(value);
      if (err) throw new GameplanError('invalid', `setting "${key}" ${err}`);
      continue;
    }
    const def = DEFAULTS[key as keyof Settings];
    if (typeof value !== typeof def) throw new GameplanError('invalid', `setting "${key}" must be a ${typeof def}`);
    const allowed = ENUMS[key as keyof Settings];
    if (allowed && !allowed.includes(value as string)) throw new GameplanError('invalid', `setting "${key}" must be one of ${allowed.join(', ')}`);
    if (key === 'time_zone' && !isValidTimeZone(value)) throw new GameplanError('invalid', `"${String(value)}" is not a valid IANA time zone`);
    if (key === 'accent' && !/^#[0-9a-fA-F]{6}$/.test(value as string)) throw new GameplanError('invalid', 'setting "accent" must be a #RRGGBB colour');
    if (key === 'port' && (!Number.isInteger(value) || (value as number) < 1024 || (value as number) > 65535))
      throw new GameplanError('invalid', 'setting "port" must be an integer 1024..65535');
    if (key === 'rescheduled_days' && (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 365))
      throw new GameplanError('invalid', 'setting "rescheduled_days" must be an integer 1..365');
  }
  return patch as SettingsPatch;
}

export function publicSettings(s: Settings): Omit<Settings, 'mcp_token'> & { mcp_token_set: boolean } {
  const { mcp_token, ...rest } = s;
  return { ...rest, mcp_token_set: mcp_token !== null };
}

export function assertAgentAllowed(settings: Settings, actor: string, action: AgentAction, reason?: string): void {
  if (!isAgent(actor)) return;
  if (action === 'archive' && !settings.agents_can_archive)
    throw new GameplanError('forbidden', 'Agents may not archive (setting agents_can_archive is off). Ask the user to archive it, or to turn the setting on.');
  if (action === 'create_project' && !settings.agents_can_create_projects)
    throw new GameplanError('forbidden', 'Agents may not create projects (setting agents_can_create_projects is off).');
  if (action === 'move_dates' && settings.agents_require_reason && !reason?.trim())
    throw new GameplanError('forbidden', 'A reason is required when an agent moves dates (setting agents_require_reason).');
}
