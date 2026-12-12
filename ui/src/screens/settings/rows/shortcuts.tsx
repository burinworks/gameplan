import { useState } from 'react';
import { native } from '../../../shell/native';
import { ShortcutRecorder } from '../../../ui/ShortcutRecorder';
import type { RowCtx, RowDef } from './types';

type HotkeyId = 'hotkey_capture' | 'hotkey_popover';
const SLOT: Record<HotkeyId, 'capture' | 'popover'> = { hotkey_capture: 'capture', hotkey_popover: 'popover' };
export const REFUSED = 'Already used by another app';

export function HotkeyControl({ id, label, c }: { id: HotkeyId; label: string; c: Pick<RowCtx, 's' | 'save'> }) {
  const [error, setError] = useState('');
  const current = { capture: c.s.hotkey_capture, popover: c.s.hotkey_popover };
  const apply = async (value: string | null) => {
    setError('');
    const next = { ...current, [SLOT[id]]: value };
    const errors = await native.setHotkeys(next);
    if (errors[SLOT[id]]) {
      setError(REFUSED);
      await native.setHotkeys(current);
      return;
    }
    await c.save({ [id]: value });
  };
  return (
    <span className="gp-set-hotkey__control">
      <ShortcutRecorder label={label} value={c.s[id]} onRecord={(a) => void apply(a)} onClear={() => void apply(null)} />
      {error && (
        <span className="gp-set-row__error" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}

const hotkeyRow = (id: HotkeyId, label: string, icon: RowDef['icon'], tile: string, keywords: string[]): RowDef => ({
  id,
  page: 'shortcuts',
  part: 'Anywhere on your Mac',
  label,
  keywords: ['global', 'hotkey', 'shortcut', ...keywords],
  icon,
  tile,
  render: (c) => <HotkeyControl id={id} label={label} c={c} />,
});

export const shortcutsRows: RowDef[] = [
  hotkeyRow('hotkey_capture', 'Quick add', 'plus', '#2F6BF0', ['capture', 'inbox']),
  hotkeyRow('hotkey_popover', 'Show popover', 'menuBar', '#5B5BD6', ['menu bar']),
];
