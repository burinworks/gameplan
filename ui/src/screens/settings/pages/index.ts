import type { JSX } from 'react';
import type { SettingsPage } from '../sheetState';

export const PAGE_COMPONENTS: Record<SettingsPage, (() => JSX.Element) | null> = {
  general: null,
  appearance: null,
  notifications: null,
  shortcuts: null,
  'date-time': null,
  tasks: null,
  agents: null,
  data: null,
};
