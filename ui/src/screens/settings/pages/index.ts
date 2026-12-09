import type { JSX } from 'react';
import type { SettingsPage } from '../sheetState';
import { GeneralPage } from './GeneralPage';

export const PAGE_COMPONENTS: Record<SettingsPage, (() => JSX.Element) | null> = {
  general: GeneralPage,
  appearance: null,
  notifications: null,
  shortcuts: null,
  'date-time': null,
  tasks: null,
  agents: null,
  data: null,
};
