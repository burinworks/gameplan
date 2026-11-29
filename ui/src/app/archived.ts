import { useSearch } from 'wouter';
import { useOverview } from '../api/hooks';

/**
 * Whether the project `slug` is archived: `?archived=1` in the URL (a row on the Archived page), or the overview lists it
 * (the flag is gone after opening a task or switching routes).
 */
export function useArchivedFlag(slug: string | undefined): boolean {
  const search = useSearch();
  const ov = useOverview();
  if (!slug) return false;
  return new URLSearchParams(search).get('archived') === '1' || !!ov.data?.archived.some((a) => a.slug === slug);
}
