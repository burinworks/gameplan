import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { fmtActor, fmtStamp } from '../../lib/format';
import { useDateTimePrefs } from '../../lib/useDateTimePrefs';
import { Button } from '../../ui';
import { Icon } from '../../ui/Icon';
import { MOTION, useDeferredClose } from '../../ui/motion';
import { toast } from '../../ui/toast';

export function InboxPeek({ item, onClose, actions }: { item: { text: string; by: string; at: string }; onClose(): void; actions?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const prefs = useDateTimePrefs();
  const leave = useDeferredClose(onClose, MOTION.d2);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    box.current?.focus();
    return () => prev?.focus?.();
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    const onSelf = e.target === box.current || (e.target as HTMLElement).classList?.contains('gp-peek__body');
    if (e.key === 'Escape' || (e.key === ' ' && onSelf)) {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  };

  const copy = () =>
    navigator.clipboard.writeText(item.text).then(
      () => toast({ message: 'Copied' }),
      () => toast({ kind: 'error', message: "Couldn't copy" }),
    );

  return createPortal(
    <div className="gp-peek__tint" data-state={leave.closing ? 'closing' : 'open'} onMouseDown={(e) => e.target === e.currentTarget && leave.close()}>
      <div ref={box} className="gp-peek" role="dialog" aria-modal="true" aria-label="Inbox item" tabIndex={-1} onKeyDown={onKeyDown}>
        <button type="button" className="gp-peek__close" aria-label="Close" onClick={leave.close}>
          <Icon name="close" size={14} />
        </button>
        <div className="gp-peek__body gp-selectable" dir="auto" tabIndex={-1}>
          {item.text}
        </div>
        <div className="gp-peek__foot">
          <span className="gp-peek__meta">{`${fmtActor(item.by)} · ${fmtStamp(item.at, new Date(), prefs)}`}</span>
          <div className="gp-inbox__actions">
            <Button variant="quiet" className="gp-inbox__btn" label="Copy" onClick={() => void copy()} />
            {actions}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
