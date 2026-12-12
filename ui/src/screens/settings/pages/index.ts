import type { JSX } from 'react';
import type { SettingsPage } from '../sheetState';
import { AppearancePage } from './AppearancePage';
import { AgentsPage } from './AgentsPage';
import { DataPage } from './DataPage';
import { DateTimePage } from './DateTimePage';
import { GeneralPage } from './GeneralPage';
import { NotificationsPage } from './NotificationsPage';
import { ShortcutsPage } from './ShortcutsPage';
import { TasksPage } from './TasksPage';

export const PAGE_COMPONENTS: Record<SettingsPage, (() => JSX.Element | null) | null> = {
  general: GeneralPage,
  appearance: AppearancePage,
  notifications: NotificationsPage,
  shortcuts: ShortcutsPage,
  'date-time': DateTimePage,
  tasks: TasksPage,
  agents: AgentsPage,
  data: DataPage,
};
