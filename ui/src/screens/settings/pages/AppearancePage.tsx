import { useState } from 'react';
import { useSettings } from '../../../api/hooks';
import { RowPanel, SettingRow, useSaveSettings } from '../rows';
import { Tooltip } from '../../../ui';
import { AccentStrip, APP_ICON_TIP, AppIconPicker, ThemePicker } from '../rows/appearance';
import { TimelinePreview } from './TimelinePreview';

export { ACCENTS } from '../rows/appearance';

export function AppearancePage() {
  const s = useSettings().data;
  const [error, setError] = useState('');
  const save = useSaveSettings(setError);
  if (!s) return null;
  return (
    <div className="gp-set-cols">
      <div className="gp-set-col">
        <section className="gp-set-group" aria-label="Theme">
          <h3 className="gp-set-group__title">Theme</h3>
          <ThemePicker s={s} save={save} />
        </section>
        <section className="gp-set-group" aria-label="Accent colour">
          <h3 className="gp-set-group__title">Accent colour</h3>
          <AccentStrip s={s} save={save} />
          {error && (
            <p className="gp-set-row__error" role="alert">
              {error}
            </p>
          )}
        </section>
        <RowPanel title="Window">
          <SettingRow id="text_size" />
          <SettingRow id="compact" />
          <SettingRow id="reduce_motion" />
          <SettingRow id="transparency" />
        </RowPanel>
      </div>
      <div className="gp-set-col">
        <RowPanel title="Timeline">
          <TimelinePreview s={s} />
          <SettingRow id="bar_labels" />
          <SettingRow id="bar_colour" />
          <SettingRow id="grid_lines" />
          <SettingRow id="today_line" />
          <SettingRow id="timeline_zoom" />
        </RowPanel>
        <section className="gp-set-group" aria-label="App icon">
          <Tooltip label={APP_ICON_TIP}>
            <h3 className="gp-set-group__title">App icon</h3>
          </Tooltip>
          <AppIconPicker s={s} save={save} />
        </section>
      </div>
    </div>
  );
}
