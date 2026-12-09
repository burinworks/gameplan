import type { JSX } from 'react';
import type { SettingsPage } from '../sheetState';
import { AppearancePage } from './AppearancePage';
import { DateTimePage } from './DateTimePage';
import { GeneralPage } from './GeneralPage';

export const PAGE_COMPONENTS: Record<SettingsPage, (() => JSX.Element | null) | null> = {
  general: GeneralPage,
  appearance: AppearancePage,
  notifications: null,
  shortcuts: null,
  'date-time': DateTimePage,
  tasks: null,
  agents: null,
  data: null,
};
