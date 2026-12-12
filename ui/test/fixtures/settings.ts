import type { PublicSettings } from '../../src/api/types';

export const settingsFixture: PublicSettings = {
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
  mcp_token_set: false,
  start_hidden: true,
  open_to: 'home',
  dock_badge: 'inbox',
  reduce_motion: 'system',
  window_opacity: 60,
  bar_labels: 'inside',
  grid_lines: 'weeks',
  timeline_zoom: 'week',
  app_icon: 'default',
  notify_daily: true,
  notify_time: '09:00',
  notify_due: 'day',
  notify_excluded_projects: [],
  notify_overdue: true,
  notify_review: true,
  notify_follow_focus: true,
  hotkey_capture: 'Alt+Shift+Space',
  hotkey_popover: null,
  working_days: [1, 2, 3, 4, 5],
  default_task_days: 1,
  inbox_clear_days: 0,
  agent_blocklist: [],
  backup_every: 'daily',
  backup_keep: 30,
  backup_dir: null,
  archive_purge_days: 0,
  activity_keep_days: 0,
};

export const agentsFixture = (now: Date) => [
  { name: 'Codex', firstSeen: new Date(now.getTime() - 9 * 86_400_000).toISOString(), lastSeen: new Date(now.getTime() - 2 * 3_600_000).toISOString(), calls: 14 },
  { name: 'Claude Code', firstSeen: new Date(now.getTime() - 20 * 86_400_000).toISOString(), lastSeen: new Date(now.getTime() - 5 * 60_000).toISOString(), calls: 120 },
];

export const searchHits: Record<string, { type: string; id: string; title: string; project: string; path: string }[]> = {
  npm: [
    { type: 'project', id: 'p1', title: 'npm release', project: 'npm-release', path: 'npm release' },
    { type: 'task', id: 't9', title: 'Publish npm package', project: 'npm-release', path: 'npm release › Ship › Publish npm package' },
  ],
};
