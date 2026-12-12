import { useEffect, useState } from 'react';
import { native } from '../../../shell/native';
import { Segmented, Toggle } from '../../../ui';
import type { RowCtx, RowDef, SettingsBody } from './types';

const isOn = (b: SettingsBody) => Object.values(b).some((v) => v === true || v === 'day' || v === 'day_before');

export function saveNotify(c: Pick<RowCtx, 'save'>, body: SettingsBody): void {
  if (isOn(body)) void native.notifyPermission();
  void c.save(body);
}

function TimeField({ label, value, disabled, onSave }: { label: string; value: string; disabled: boolean; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(draft) && draft !== value) onSave(draft);
    else setDraft(value);
  };
  return (
    <input
      type="time"
      className="gp-set-time num"
      aria-label={label}
      value={draft}
      disabled={disabled}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
    />
  );
}

const toggle = (id: 'notify_digest' | 'notify_overdue' | 'notify_review' | 'notify_follow_focus', label: string, part: string, icon: RowDef['icon'], tile: string, keywords: string[]): RowDef => ({
  id,
  page: 'notifications',
  part,
  label,
  keywords,
  icon,
  tile,
  render: (c) => <Toggle label={label} checked={c.s[id]} onChange={(v) => saveNotify(c, { [id]: v })} />,
});

export const notificationsRows: RowDef[] = [
  {
    id: 'notify_due',
    page: 'notifications',
    part: 'Reminders',
    label: 'Due date reminders',
    keywords: ['remind', 'due', 'alert', 'deadline'],
    icon: 'bell',
    tile: '#E5484D',
    render: (c) => (
      <Segmented
        label="Due date reminders"
        value={c.s.notify_due as 'off' | 'day' | 'day_before'}
        options={[
          { value: 'off', label: 'Off' },
          { value: 'day', label: 'On the day' },
          { value: 'day_before', label: 'Day before' },
        ]}
        onChange={(v) => saveNotify(c, { notify_due: v })}
      />
    ),
  },
  {
    id: 'notify_due_time',
    page: 'notifications',
    part: 'Reminders',
    label: 'Reminder time',
    keywords: ['remind', 'time', 'morning'],
    icon: 'clock',
    tile: '#E8800F',
    disabled: (s) => s.notify_due === 'off',
    render: (c) => <TimeField label="Reminder time" value={c.s.notify_due_time} disabled={c.disabled} onSave={(v) => void c.save({ notify_due_time: v })} />,
  },
  toggle('notify_digest', 'Daily summary', 'Daily summary', 'sunrise', '#D79A07', ['digest', 'summary', 'morning']),
  {
    id: 'notify_digest_time',
    page: 'notifications',
    part: 'Daily summary',
    label: 'Summary time',
    keywords: ['digest', 'time'],
    icon: 'clock',
    tile: '#E8800F',
    disabled: (s) => !s.notify_digest,
    render: (c) => <TimeField label="Summary time" value={c.s.notify_digest_time} disabled={c.disabled} onSave={(v) => void c.save({ notify_digest_time: v })} />,
  },
  toggle('notify_overdue', 'Overdue tasks', 'Alerts', 'warning', '#E5484D', ['late', 'overdue', 'missed']),
  toggle('notify_review', 'Tasks ready for review', 'Alerts', 'checkCircle', '#2E9E58', ['review', 'agent', 'ai']),
  { ...toggle('notify_follow_focus', 'Follow Focus mode', 'Focus', 'moon', '#5B5BD6', ['focus', 'do not disturb']), hidden: () => true },
];
