import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';

export type DraftStatus = 'clean' | 'dirty' | 'saving';

export function useDraft<T>(server: T, save: (v: T) => void | Promise<unknown>) {
  const [value, setValue] = useState<T>(server);
  const valueRef = useRef(value);
  const serverRef = useRef(server);
  const saveRef = useRef(save);
  const focused = useRef(false);
  const status = useRef<DraftStatus>('clean');
  const saves = useRef(0);
  serverRef.current = server;
  saveRef.current = save;

  const sync = useCallback((v: T) => {
    valueRef.current = v;
    setValue(v);
  }, []);
  const set = useCallback(
    (v: T) => {
      status.current = 'dirty';
      sync(v);
    },
    [sync],
  );

  useEffect(() => {
    if (status.current === 'saving') status.current = 'clean';
    if (!focused.current && status.current === 'clean') sync(server);
  }, [server, sync]);

  const commit = useCallback(() => {
    if (status.current !== 'dirty') return;
    if (Object.is(valueRef.current, serverRef.current)) {
      status.current = 'clean';
      return;
    }
    status.current = 'saving';
    const mine = ++saves.current;
    const out = saveRef.current(valueRef.current);
    if (out && typeof (out as Promise<unknown>).then === 'function') {
      (out as Promise<unknown>).catch(() => {
        if (mine !== saves.current || status.current !== 'saving') return;
        status.current = 'clean';
        sync(serverRef.current);
      });
    }
  }, [sync]);

  const bind = {
    onFocus: () => {
      focused.current = true;
    },
    onBlur: () => {
      focused.current = false;
      commit();
      if (status.current === 'clean') sync(serverRef.current);
    },
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) commit();
      else if (e.key === 'Escape') {
        status.current = 'clean';
        sync(serverRef.current);
      }
    },
  };
  return { value, set, bind };
}
