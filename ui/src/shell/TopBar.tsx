import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { closeSettings } from '../screens/settings/sheetState';
import { onShellEvent } from './native';
import { useCaptureField } from '../lib/useCaptureField';
import { CaptureInput } from '../ui/CaptureInput';
import { Icon } from '../ui/Icon';
import { MOTION, usePresence } from '../ui/motion';
import './top-bar.css';

export const ADDED_MS = 4000;
export const REMOVED_MS = 1500;
export const NARROW_BAR = 960;

type Note = { kind: 'added' | 'removed'; n: number } | null;

function useNarrow(ref: React.RefObject<HTMLElement | null>): boolean {
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current?.closest<HTMLElement>('.gp-topbar') ?? null;
    if (!el) return;
    const apply = (w: number) => setNarrow(w > 0 && w < NARROW_BAR);
    apply(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => apply(entries[0]?.contentRect.width ?? 0));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return narrow;
}

function CaptureControl() {
  const [note, setNote] = useState<Note>(null);
  const cap = useCaptureField({ onAdded: () => setNote((n) => ({ kind: 'added', n: (n?.n ?? 0) + 1 })) });
  const input = useRef<HTMLTextAreaElement>(null);
  const narrow = useNarrow(input);

  useEffect(
    () =>
      onShellEvent('gp://capture', () => {
        const focus = () => {
          input.current?.focus();
          input.current?.select();
        };
        closeSettings();
        focus();
        requestAnimationFrame(focus);
      }),
    [],
  );

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), note.kind === 'added' ? ADDED_MS : REMOVED_MS);
    return () => clearTimeout(t);
  }, [note]);

  const undo = () => {
    cap.undo().then(
      () => setNote((n) => ({ kind: 'removed', n: (n?.n ?? 0) + 1 })),
      () => setNote(null),
    );
  };

  const inside = narrow && note !== null;
  const outside = usePresence(note !== null && !inside, MOTION.d1);
  const lastNote = useRef(note);
  if (note) lastNote.current = note;
  const shown = note ?? lastNote.current;
  const noteBody =
    shown?.kind === 'removed' ? (
      <span className="gp-topbar__notetext">Removed</span>
    ) : (
      <>
        <span className="gp-topbar__check">
          <Icon name="check" size={12} />
        </span>
        <span className="gp-topbar__notetext">Added to Inbox</span>
        <button type="button" className="gp-topbar__undo" onClick={undo}>
          Undo
        </button>
      </>
    );

  return (
    <>
      {outside.mounted && !inside && (
        <div className="gp-topbar__note" role="status" data-state={outside.state}>
          {noteBody}
        </div>
      )}
      <CaptureInput
        className={`gp-topbar__capture${inside ? ' is-noted' : ''}`}
        look="bar"
        inputRef={input}
        label="Capture to Inbox"
        placeholder={inside ? (note?.kind === 'removed' ? 'Removed' : 'Added to Inbox') : 'Capture to Inbox…'}
        icon={<span className="gp-topbar__icon">{inside && note?.kind === 'added' ? <Icon name="check" size={14} /> : <Icon name="inbox" size={14} />}</span>}
        value={cap.text}
        onChange={cap.setText}
        onSubmit={() => void cap.submit()}
        escapeBlurs
        trailing={
          inside ? (
            <>
              {note?.kind === 'added' && (
                <button type="button" className="gp-topbar__undo" onClick={undo}>
                  Undo
                </button>
              )}
              <span className="gp-topbar__sr" role="status">
                {note?.kind === 'removed' ? 'Removed' : 'Added to Inbox'}
              </span>
            </>
          ) : undefined
        }
      />
    </>
  );
}

export function SearchIconPlaceholder() {
  return (
    <button type="button" className="gp-topbar__searchbtn" aria-label="Search">
      <Icon name="search" size={16} />
    </button>
  );
}

export function TopBar({ search }: { search?: ReactNode }) {
  return (
    <div className="gp-topbar" role="toolbar" aria-label="Top bar" data-tauri-drag-region>
      <div className="gp-topbar__search">{search ?? <SearchIconPlaceholder />}</div>
      <div className="gp-topbar__spacer" data-tauri-drag-region />
      <CaptureControl />
    </div>
  );
}
