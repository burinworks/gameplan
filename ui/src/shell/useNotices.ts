import { useEffect } from 'react';
import { noticeHub } from '../api/live';
import { paths } from '../app/routes';
import { native } from './native';

export function useNotices(): void {
  const inPopover = typeof location !== 'undefined' && location.pathname === paths.menubar;
  useEffect(() => {
    if (!inPopover) return;
    return noticeHub.on((n) => void native.notify(n));
  }, [inPopover]);
}
