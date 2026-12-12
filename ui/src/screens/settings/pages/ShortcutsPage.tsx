import { useState } from 'react';
import { useSettings } from '../../../api/hooks';
import { APP_SHORTCUTS } from '../../../app/shortcuts';
import { Keycaps } from '../../../ui/ShortcutRecorder';
import { Tile } from '../icons';
import { ROWS, useSaveSettings } from '../rows';
import { HotkeyControl } from '../rows/shortcuts';

const splitDisplay = (d: string) => {
  const m = d.match(/^([⌃⌥⇧⌘]*)(.+)$/)!;
  return [...m[1]!, m[2]!];
};

export function ShortcutsPage() {
  const s = useSettings().data;
  const [, setError] = useState('');
  const save = useSaveSettings(setError);
  if (!s) return null;
  const globals = ROWS.filter((r) => r.page === 'shortcuts');
  return (
    <>
      <section className="gp-set-group" aria-label="Anywhere on your Mac">
        <h3 className="gp-set-group__title">Anywhere on your Mac</h3>
        <div className="gp-set-hotkeys">
          {globals.map((r) => (
            <div key={r.id} className="gp-set-hotkey" role="group" aria-label={r.label} data-row={r.id}>
              <div className="gp-set-hotkey__head">
                <Tile name={r.icon} colour={r.tile} />
                <span>{r.label}</span>
              </div>
              <HotkeyControl id={r.id as 'hotkey_capture' | 'hotkey_popover'} label={r.label} c={{ s, save }} />
            </div>
          ))}
        </div>
      </section>
      <section className="gp-set-group" aria-label="In Gameplan">
        <h3 className="gp-set-group__title">In Gameplan</h3>
        <ul className="gp-set-panel gp-set-keys">
          {APP_SHORTCUTS.map((k) => (
            <li key={k.label} className="gp-set-row">
              <span className="gp-set-row__label">{k.label}</span>
              <Keycaps keys={splitDisplay(k.display)} />
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
