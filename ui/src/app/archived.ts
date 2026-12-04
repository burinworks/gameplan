import { useSearch } from 'wouter';
import { useOverview } from '../api/hooks';

export function useArchivedFlag(slug: string | undefined): boolean {
  const search = useSearch();
  const ov = useOverview();
  if (!slug) return false;
  return new URLSearchParams(search).get('archived') === '1' || !!ov.data?.archived.some((a) => a.slug === slug);
}
