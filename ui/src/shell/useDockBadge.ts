import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useBadge, useSettings, type BadgeCounts } from '../api/hooks';
import { paths } from '../app/routes';
import { native } from './native';

export function msToMidnight(now: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const elapsed = (n('hour') * 3600 + n('minute') * 60 + n('second')) * 1000 + now.getMilliseconds();
  return 24 * 3600 * 1000 - elapsed;
}

export function useDockBadge(): void {
  const inPopover = typeof location !== 'undefined' && location.pathname === paths.menubar;
  const qc = useQueryClient();
  const s = useSettings().data;
  const badge = useBadge(inPopover);
  const kind = s?.dock_badge;
  const count = kind && kind !== 'none' && badge.data ? badge.data[kind as keyof BadgeCounts] : null;

  useEffect(() => {
    if (!inPopover || !kind) return;
    void native.setDockBadge(kind === 'none' ? null : count && count > 0 ? count : null);
  }, [inPopover, kind, count]);

  const tz = s?.time_zone;
  useEffect(() => {
    if (!inPopover || !tz) return;
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      timer = setTimeout(() => {
        void qc.invalidateQueries({ queryKey: ['badge'] });
        arm();
      }, msToMidnight(new Date(), tz) + 1000);
    };
    arm();
    return () => clearTimeout(timer);
  }, [inPopover, tz, qc]);
}
