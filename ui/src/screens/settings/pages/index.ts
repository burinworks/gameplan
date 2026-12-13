import type { JSX } from 'react';
import type { SettingsPage } from '../sheetState';
import { AboutPage } from './AboutPage';
import { AppearancePage } from './AppearancePage';
import { DataPage } from './DataPage';
import { DateTimePage } from './DateTimePage';
import { GeneralPage } from './GeneralPage';
import { NotificationsPage } from './NotificationsPage';
import { ShortcutsPage } from './ShortcutsPage';

export const PAGE_COMPONENTS: Record<SettingsPage, (() => JSX.Element | null) | null> = {
  general: GeneralPage,
  appearance: AppearancePage,
  notifications: NotificationsPage,
  shortcuts: ShortcutsPage,
  'date-time': DateTimePage,
  data: DataPage,
  about: AboutPage,
};
