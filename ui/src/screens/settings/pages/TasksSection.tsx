import { useState } from 'react';
import { useSettings } from '../../../api/hooks';
import { RowPanel, SettingRow, useSaveSettings } from '../rows';
import { DurationPicker } from '../rows/tasks';

export function TasksSection() {
  const s = useSettings().data;
  const [error, setError] = useState('');
  const save = useSaveSettings(setError);
  if (!s) return null;
  return (
    <section className="gp-set-section" aria-label="Tasks & Inbox">
      <h2 className="gp-set-section__title">Tasks &amp; Inbox</h2>
      <section className="gp-set-group" aria-label="Default task duration">
        <DurationPicker s={s} save={save} />
        {error && (
          <p className="gp-set-row__error" role="alert">
            {error}
          </p>
        )}
      </section>
      <RowPanel label="Home & Inbox">
        <SettingRow id="rescheduled_days" />
        <SettingRow id="inbox_clear_days" />
      </RowPanel>
    </section>
  );
}
