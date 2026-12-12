import { describe, expect, it } from 'vitest';
import type { RowDef } from '../src/screens/settings/rows/types';
import { searchSettings } from '../src/screens/settings/search';
import type { SettingsPage } from '../src/screens/settings/sheetState';

const row = (id: string, page: SettingsPage, part: string | undefined, label: string, keywords: string[]): RowDef => ({
  id,
  page,
  part,
  label,
  keywords,
  icon: 'gear',
  tile: '#000',
  render: () => null,
});

const rows = [
  row('theme', 'appearance', undefined, 'Theme', ['dark mode']),
  row('bar_labels', 'appearance', 'Timeline', 'Bar labels', []),
  row('dock_badge', 'general', undefined, 'Badge app icon', ['dock']),
];

describe('searchSettings', () => {
  it('matches labels and keywords, case-insensitive, inside words', () => {
    expect(searchSettings('DARK', rows)).toEqual([{ crumb: 'Appearance', rows: [rows[0]] }]);
    expect(searchSettings('abel', rows)[0]!.crumb).toBe('Appearance › Timeline');
    expect(searchSettings('ock', rows)[0]!.rows[0]!.id).toBe('dock_badge');
  });

  it('groups in nav order and returns [] for no match or blank', () => {
    expect(searchSettings('a', rows).map((g) => g.crumb)).toEqual(['General', 'Appearance', 'Appearance › Timeline']);
    expect(searchSettings('zzz', rows)).toEqual([]);
    expect(searchSettings('  ', rows)).toEqual([]);
  });
});
