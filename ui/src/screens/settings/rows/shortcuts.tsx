import { useRef, useState } from 'react';
import { native } from '../../../shell/native';
import { ShortcutRecorder } from '../../../ui/ShortcutRecorder';
import type { RowCtx, RowDef } from './types';

export const REFUSED = 'Already used by another app';

export function HotkeyControl({ label, c }: { label: string; c: Pick<RowCtx, 's' | 'save'> }) {
  const [error, setError] = useState('');
  const current = c.s.hotkey_capture;
  const recorded = useRef(false);
  const onRecording = (on: boolean) => {
    if (on) {
      recorded.current = false;
      void native.setHotkeys({ capture: null });
    } else if (!recorded.current) void native.setHotkeys({ capture: current });
  };
  const apply = async (value: string | null) => {
    recorded.current = true;
    setError('');
    const errors = await native.setHotkeys({ capture: value });
    if (errors.capture) {
      setError(REFUSED);
      await native.setHotkeys({ capture: current });
      return;
    }
    await c.save({ hotkey_capture: value });
  };
  return (
    <span className="gp-set-hotkey__control">
      <ShortcutRecorder label={label} value={current} onRecord={(a) => void apply(a)} onClear={() => void apply(null)} onRecording={onRecording} />
      {error && (
        <span className="gp-set-row__error" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}

export const shortcutsRows: RowDef[] = [
  {
    id: 'hotkey_capture',
    page: 'shortcuts',
    part: 'Anywhere on your Mac',
    label: 'Quick add',
    keywords: ['global', 'hotkey', 'shortcut', 'capture', 'inbox', 'menu bar', 'popover'],
    icon: 'plus',
    tile: '#2F6BF0',
    render: (c) => <HotkeyControl label="Quick add" c={c} />,
  },
];
