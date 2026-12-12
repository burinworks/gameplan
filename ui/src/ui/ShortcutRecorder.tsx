import { useEffect, useRef, useState } from 'react';
import { acceleratorKeys, toAccelerator } from '../lib/accelerator';

export function Keycaps({ keys }: { keys: string[] }) {
  return (
    <span className="gp-keycaps">
      {keys.map((k, i) => (
        <kbd key={i} className="gp-keycap">
          {k}
        </kbd>
      ))}
    </span>
  );
}

const MODIFIER_KEYS = new Set(['Meta', 'Control', 'Alt', 'Shift', 'CapsLock', 'Fn']);

function heldMods(e: KeyboardEvent): string {
  return [e.ctrlKey && '⌃', e.altKey && '⌥', e.shiftKey && '⇧', e.metaKey && '⌘'].filter(Boolean).join('');
}

export function ShortcutRecorder({
  label,
  value,
  onRecord,
  onClear,
  onRecording,
}: {
  label: string;
  value: string | null;
  onRecord: (accelerator: string) => void;
  onClear: () => void;
  onRecording?: (on: boolean) => void;
}) {
  const [recording, setRecordingState] = useState(false);
  const [held, setHeld] = useState('');
  const [hint, setHint] = useState('');
  const field = useRef<HTMLButtonElement>(null);
  const report = useRef(onRecording);
  report.current = onRecording;
  const setRecording = (on: boolean) => {
    setRecordingState(on);
    setHeld('');
    setHint('');
  };
  const was = useRef(false);
  useEffect(() => {
    if (recording) field.current?.focus();
    if (was.current !== recording) report.current?.(recording);
    was.current = recording;
  }, [recording]);

  if (recording) {
    return (
      <button
        ref={field}
        type="button"
        className="gp-recorder gp-recorder--on"
        aria-label={`Type a shortcut for ${label}`}
        onBlur={() => setRecording(false)}
        onKeyUp={(e) => setHeld(heldMods(e.nativeEvent))}
        onKeyDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (e.key === 'Escape') return setRecording(false);
          const a = toAccelerator(e.nativeEvent);
          if (a) {
            setRecording(false);
            onRecord(a);
            return;
          }
          setHeld(heldMods(e.nativeEvent));
          if (!MODIFIER_KEYS.has(e.key)) setHint('Add ⌘, ⌃ or ⌥');
        }}
      >
        {held ? <Keycaps keys={held.split('')} /> : hint || 'Type a shortcut…'}
      </button>
    );
  }
  if (!value) {
    return (
      <button type="button" className="gp-recorder" aria-label={`${label}: record shortcut`} onClick={() => setRecording(true)}>
        Record shortcut
      </button>
    );
  }
  return (
    <span className="gp-recorder__set">
      <Keycaps keys={acceleratorKeys(value)} />
      <span className="gp-recorder__actions">
        <button type="button" className="gp-set__btn" onClick={() => setRecording(true)}>
          Change
        </button>
        <button type="button" className="gp-set__btn" onClick={onClear}>
          Clear
        </button>
      </span>
    </span>
  );
}
