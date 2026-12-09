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

export function ShortcutRecorder({
  label,
  value,
  onRecord,
  onClear,
}: {
  label: string;
  value: string | null;
  onRecord: (accelerator: string) => void;
  onClear: () => void;
}) {
  const [recording, setRecording] = useState(false);
  const field = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (recording) field.current?.focus();
  }, [recording]);

  if (recording) {
    return (
      <button
        ref={field}
        type="button"
        className="gp-recorder gp-recorder--on"
        aria-label={`Type a shortcut for ${label}`}
        onBlur={() => setRecording(false)}
        onKeyDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (e.key === 'Escape') return setRecording(false);
          const a = toAccelerator(e.nativeEvent);
          if (!a) return;
          setRecording(false);
          onRecord(a);
        }}
      >
        Type a shortcut…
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
