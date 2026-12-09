import { ROWS } from './rows';
import type { RowDef } from './rows/types';
import { SETTINGS_PAGES } from './sheetState';

export interface ResultGroup {
  crumb: string;
  rows: RowDef[];
}

export function searchSettings(q: string, rows: RowDef[] = ROWS): ResultGroup[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return [];
  const hits = rows.filter((r) => r.label.toLowerCase().includes(needle) || r.keywords.some((k) => k.toLowerCase().includes(needle)));
  const groups: ResultGroup[] = [];
  for (const page of SETTINGS_PAGES) {
    const onPage = hits.filter((r) => r.page === page.id);
    const seen = [...new Set(onPage.map((r) => r.part))];
    const parts = seen.includes(undefined) ? [undefined, ...seen.filter((x) => x !== undefined)] : seen;
    for (const part of parts) {
      groups.push({ crumb: part ? `${page.label} › ${part}` : page.label, rows: onPage.filter((r) => r.part === part) });
    }
  }
  return groups;
}
