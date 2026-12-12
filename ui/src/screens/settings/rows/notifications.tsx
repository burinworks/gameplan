import { useEffect, useRef, useState } from 'react';
import { useProjects } from '../../../api/hooks';
import { useDateTimePrefs } from '../../../lib/useDateTimePrefs';
import { TimePicker } from '../../../ui/TimePicker';
import { native } from '../../../shell/native';
import { Popover, Segmented, Toggle } from '../../../ui';
import type { RowCtx, RowDef, SettingsBody } from './types';

const isOn = (b: SettingsBody) => Object.values(b).some((v) => v === true);

export function saveNotify(c: Pick<RowCtx, 'save'>, body: SettingsBody): void {
  if (isOn(body)) void native.notifyPermission();
  void c.save(body);
}

type ToggleId = 'notify_reminders' | 'notify_summary' | 'notify_overdue' | 'notify_review' | 'notify_follow_focus';
type Block = { on: 'notify_reminders' | 'notify_summary'; time: 'notify_reminders_time' | 'notify_summary_time'; excluded: 'notify_reminders_excluded' | 'notify_summary_excluded'; timeLabel: string; listLabel: string; hint: string };

const REMINDERS: Block = {
  on: 'notify_reminders',
  time: 'notify_reminders_time',
  excluded: 'notify_reminders_excluded',
  timeLabel: 'Reminder time',
  listLabel: 'Projects in reminders',
  hint: 'Unticked projects get no reminders, overdue or review alerts.',
};
const SUMMARY: Block = {
  on: 'notify_summary',
  time: 'notify_summary_time',
  excluded: 'notify_summary_excluded',
  timeLabel: 'Summary time',
  listLabel: 'Projects in the summary',
  hint: 'Unticked projects stay out of the daily summary.',
};

const toggle = (id: ToggleId, label: string, part: string, icon: RowDef['icon'], tile: string, keywords: string[]): RowDef => ({
  id,
  page: 'notifications',
  part,
  label,
  keywords,
  icon,
  tile,
  render: (c) => <Toggle label={label} checked={c.s[id]} onChange={(v) => saveNotify(c, { [id]: v })} />,
});

function ProjectsPicker({ c, b }: { c: RowCtx; b: Block }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const projects = useProjects('active').data ?? [];
  const list = c.s[b.excluded];
  const out = new Set(list);
  const left = projects.filter((p) => out.has(p.id)).length;
  const flip = (id: string, on: boolean) => void c.save({ [b.excluded]: on ? list.filter((x) => x !== id) : [...list, id] });
  return (
    <>
      <button ref={btn} type="button" className="gp-select" aria-haspopup="dialog" aria-expanded={open} disabled={c.disabled} onClick={() => setOpen((o) => !o)}>
        <span className="gp-select__label">{left ? `${left} left out` : 'All projects'}</span>
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={btn} label={b.listLabel} role="dialog" align="end" gap={6} className="gp-menu gp-set-projects">
        <p className="gp-set-projects__hint">{b.hint}</p>
        {projects.map((p) => (
          <label key={p.id} className="gp-set-projects__item">
            <input type="checkbox" checked={!out.has(p.id)} onChange={(e) => flip(p.id, e.currentTarget.checked)} />
            <span className="gp-set-projects__dot" style={{ background: p.color ?? 'var(--gp-text3)' }} aria-hidden="true" />
            <span dir="auto">{p.name}</span>
          </label>
        ))}
        {projects.length === 0 && <p className="gp-set-projects__hint">No active projects</p>}
      </Popover>
    </>
  );
}

function SendAt({ c, b }: { c: RowCtx; b: Block }) {
  const { timeFormat } = useDateTimePrefs();
  return <TimePicker label={b.timeLabel} value={c.s[b.time]} h12={timeFormat === '12h'} disabled={c.disabled} onChange={(v) => void c.save({ [b.time]: v })} />;
}

const blockRows = (b: Block, part: string, timeTip: string, disabledTime: RowDef['disabled']): RowDef[] => [
  {
    id: b.time,
    page: 'notifications',
    part,
    label: 'Send at',
    keywords: ['time', 'morning', part.toLowerCase()],
    icon: 'clock',
    tile: '#E8800F',
    tooltip: timeTip,
    disabled: disabledTime,
    render: (c) => <SendAt c={c} b={b} />,
  },
  {
    id: b.excluded,
    page: 'notifications',
    part,
    label: 'Projects',
    keywords: ['project', 'exclude', 'mute', 'quiet', 'include', part.toLowerCase()],
    icon: 'folder',
    tile: '#2E9E58',
    disabled: (s) => !s[b.on],
    render: (c) => <ProjectsPicker c={c} b={b} />,
  },
];

export const notificationsRows: RowDef[] = [
  toggle('notify_reminders', 'Reminders', 'Reminders', 'bell', '#E5484D', ['remind', 'due', 'deadline']),
  {
    id: 'notify_due',
    page: 'notifications',
    part: 'Reminders',
    label: 'Remind about',
    keywords: ['remind', 'due', 'deadline', 'day before'],
    icon: 'calendar',
    tile: '#2F6BF0',
    disabled: (s) => !s.notify_reminders,
    render: (c) => (
      <Segmented
        label="Remind about"
        value={c.s.notify_due as 'day' | 'day_before'}
        options={[
          { value: 'day', label: 'Due today' },
          { value: 'day_before', label: 'Day before' },
        ]}
        onChange={(v) => void c.save({ notify_due: v })}
      />
    ),
  },
  ...blockRows(REMINDERS, 'Reminders', 'Reminders and overdue alerts go out at this time', (s) => !s.notify_reminders && !s.notify_overdue),
  toggle('notify_summary', 'Daily summary', 'Daily summary', 'sunrise', '#E8800F', ['summary', 'digest', 'morning', 'daily']),
  ...blockRows(SUMMARY, 'Daily summary', 'The summary of what is due and what slipped goes out at this time', (s) => !s.notify_summary),
  toggle('notify_overdue', 'Overdue tasks', 'Alerts', 'warning', '#E5484D', ['late', 'overdue', 'missed']),
  toggle('notify_review', 'Tasks ready for review', 'Alerts', 'checkCircle', '#2E9E58', ['review', 'agent', 'ai']),
  { ...toggle('notify_follow_focus', 'Follow Focus mode', 'Focus', 'moon', '#5B5BD6', ['focus', 'do not disturb']), hidden: () => true },
];
