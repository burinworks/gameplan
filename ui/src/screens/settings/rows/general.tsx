import { native } from '../../../shell/native';
import { Segmented, Select, Toggle } from '../../../ui';
import type { RowDef } from './types';

export const DOCK_BADGE_OPTIONS = [
  { value: 'none', label: 'Off' },
  { value: 'inbox', label: 'Inbox items' },
  { value: 'overdue', label: 'Overdue tasks' },
  { value: 'review', label: 'Waiting for review' },
];

export const generalRows: RowDef[] = [
  {
    id: 'open_at_login',
    page: 'general',
    part: 'Launch',
    label: 'Open at login',
    keywords: ['startup', 'login item', 'start'],
    icon: 'power',
    tile: '#2E9E58',
    render: ({ s, save }) => (
      <Toggle label="Open at login" checked={s.open_at_login} onChange={(v) => void save({ open_at_login: v }, () => void native.setLoginItem(v))} />
    ),
  },
  {
    id: 'start_hidden',
    page: 'general',
    part: 'Launch',
    label: 'Hide window at login',
    keywords: ['background', 'hidden', 'startup'],
    icon: 'eyeOff',
    tile: '#8E8E93',
    disabled: (s) => !s.open_at_login,
    render: ({ s, set }) => <Toggle label="Hide window at login" checked={s.start_hidden} onChange={(v) => set('start_hidden', v)} />,
  },
  {
    id: 'open_to',
    page: 'general',
    part: 'Launch',
    label: 'Open on launch',
    keywords: ['start screen', 'home', 'last screen'],
    icon: 'home',
    tile: '#2F6BF0',
    render: ({ s, set }) => (
      <Segmented
        label="Open on launch"
        value={s.open_to as 'home' | 'last' | 'inbox'}
        options={[
          { value: 'home', label: 'Home' },
          { value: 'last', label: 'Last screen' },
          { value: 'inbox', label: 'Inbox' },
        ]}
        onChange={(v) => set('open_to', v)}
      />
    ),
  },
  {
    id: 'menu_bar_icon',
    page: 'appearance',
    part: 'Menu bar & Dock',
    label: 'Show in menu bar',
    keywords: ['menu bar icon', 'tray', 'status bar'],
    icon: 'menuBar',
    tile: '#5F6670',
    render: ({ s, save }) => (
      <Toggle label="Show in menu bar" checked={s.menu_bar_icon} onChange={(v) => void save({ menu_bar_icon: v }, () => void native.setMenuBarIcon(v))} />
    ),
  },
  {
    id: 'dock_badge',
    page: 'appearance',
    part: 'Menu bar & Dock',
    label: 'Badge app icon',
    keywords: ['dock', 'count', 'badge'],
    icon: 'badge',
    tile: '#E5484D',
    render: ({ s, set }) => <Select label="Badge app icon" value={s.dock_badge} options={DOCK_BADGE_OPTIONS} align="end" onChange={(v) => set('dock_badge', v)} />,
  },
];
