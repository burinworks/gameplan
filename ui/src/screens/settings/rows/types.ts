import type { ReactNode } from 'react';
import type { PublicSettings } from '../../../api/types';
import type { SettingsIcon } from '../icons';
import type { SettingsPage } from '../sheetState';

export type RowId = string;
export type SettingsBody = Partial<Omit<PublicSettings, 'mcp_token_set'>>;

export interface RowCtx {
  s: PublicSettings;
  set: <K extends keyof PublicSettings>(k: K, v: PublicSettings[K]) => void;
  save: (body: SettingsBody, after?: () => void) => Promise<boolean>;
  setError: (msg: string) => void;
  error?: string;
  disabled: boolean;
}

export interface RowDef {
  id: RowId;
  page: SettingsPage;
  part?: string;
  label: string;
  keywords: string[];
  icon: SettingsIcon;
  tile: string;
  tooltip?: string;
  sub?: (s: PublicSettings) => ReactNode;
  hidden?: (s: PublicSettings) => boolean;
  disabled?: (s: PublicSettings) => boolean;
  useTone?: () => 'bad' | undefined;
  useDisabled?: () => boolean;
  useHidden?: () => boolean;
  render: (c: RowCtx) => ReactNode;
}
