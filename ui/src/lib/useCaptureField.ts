import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { normalizeInboxText } from '../../../src/domain/inbox-text';
import { api, ApiError } from '../api/client';
import { setErrorLine } from '../api/hooks';
import type { InboxItem } from '../api/types';
import { errorLine } from './format';

export const OFFLINE_CAPTURE = "Couldn't reach Gameplan. Your text is still here.";

export interface CaptureField {
  text: string;
  setText(v: string): void;
  submit(): Promise<void>;
  pending: boolean;
  error: string | null;
  lastAdded: InboxItem | null;
  undo(): Promise<void>;
}

export function useCaptureField(opts?: { onAdded?: (item: InboxItem) => void; toastErrors?: boolean }): CaptureField {
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastAdded, setLastAdded] = useState<InboxItem | null>(null);
  const busy = useRef(false);
  const onAdded = useRef(opts?.onAdded);
  onAdded.current = opts?.onAdded;
  const toastErrors = opts?.toastErrors !== false;

  const submit = useCallback(async () => {
    const t = normalizeInboxText(text);
    if (!t || busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      const item = await api<InboxItem>('POST', '/api/inbox', { text: t });
      setText('');
      setLastAdded(item);
      void qc.invalidateQueries({ queryKey: ['inbox'] });
      onAdded.current?.(item);
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError('network', (e as Error).message, 0);
      setError(err.code === 'network' ? OFFLINE_CAPTURE : err.message);
      if (toastErrors) setErrorLine(errorLine(err));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }, [text, qc, toastErrors]);

  const undo = useCallback(async () => {
    const item = lastAdded;
    if (!item) return;
    try {
      await api('POST', `/api/inbox/${encodeURIComponent(item.id)}/triage`, { as: 'dismiss' });
      setLastAdded(null);
      void qc.invalidateQueries({ queryKey: ['inbox'] });
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError('network', (e as Error).message, 0);
      setErrorLine(errorLine(err));
      throw err;
    }
  }, [lastAdded, qc]);

  return { text, setText, submit, pending, error, lastAdded, undo };
}
