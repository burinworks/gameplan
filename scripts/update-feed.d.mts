export interface FeedEntry {
  version: string;
  notes: string;
  pub_date: string;
  platforms: Record<string, { signature: string; url: string }>;
}
export function feedEntry(o: { version: string; signature: string; date: string; notes: string }): FeedEntry;
export function newer(a: string, b: string | undefined): boolean;
export function nextFeeds(current: { stable: FeedEntry | null; beta: FeedEntry | null }, kind: 'beta' | 'stable', entry: FeedEntry): { stable: FeedEntry | null; beta: FeedEntry | null };
