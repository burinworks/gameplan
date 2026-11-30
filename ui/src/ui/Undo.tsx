import { useEffect, useRef } from 'react';
import { TOAST_MS, toast } from './toast';

export const UNDO_MS = TOAST_MS; // --gp-undo

/**
 * Shows "<message> · Undo" as a toast for 6s and renders nothing in place. onUndo runs if Undo is pressed;
 * otherwise onExpire runs when the toast times out or is closed. The toast outlives this component, so closing
 * the pane does not lose the Undo.
 */
export function Undo({ message, onUndo, onExpire }: { message: string; onUndo: () => void; onExpire?: () => void }) {
  const cb = useRef({ onUndo, onExpire });
  cb.current = { onUndo, onExpire };
  const shown = useRef(false);
  useEffect(() => {
    if (shown.current) return;
    shown.current = true;
    toast({
      message,
      duration: UNDO_MS,
      action: { label: 'Undo', onClick: () => cb.current.onUndo() },
      onExpire: () => cb.current.onExpire?.(),
    });
  }, [message]);
  return null;
}
