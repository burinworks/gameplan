import { useEffect, useRef, useState } from 'react';
import { useProjects } from '../../../api/hooks';
import { native } from '../../../shell/native';
import { Popover, Segmented, Toggle } from '../../../ui';
import type { RowCtx, RowDef, SettingsBody } from './types';

const isOn = (b: SettingsBody) => Object.values(b).some((v) => v === true);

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

const toggle = (id: 'notify_daily' | 'notify_overdue' | 'notify_review' | 'notify_follow_focus', label: string, part: string, icon: RowDef['icon'], tile: string, keywords: string[]): RowDef => ({
  id,
  page: 'notifications',
  part,
  label,
  keywords,
  icon,
  tile,
  render: (c) => <Toggle label={label} checked={c.s[id]} onChange={(v) => saveNotify(c, { [id]: v })} />,
});

function ProjectsPicker({ c }: { c: RowCtx }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const projects = useProjects('active').data ?? [];
  const out = new Set(c.s.notify_excluded_projects);
  const left = projects.filter((p) => out.has(p.id)).length;
  const toggle = (id: string, on: boolean) => {
    const next = on ? c.s.notify_excluded_projects.filter((x) => x !== id) : [...c.s.notify_excluded_projects, id];
    void c.save({ notify_excluded_projects: next });
  };
  return (
    <>
      <button ref={btn} type="button" className="gp-select" aria-haspopup="dialog" aria-expanded={open} disabled={c.disabled} onClick={() => setOpen((o) => !o)}>
        <span className="gp-select__label">{left ? `${left} left out` : 'All projects'}</span>
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={btn} label="Projects in reminders" role="dialog" align="end" gap={6} className="gp-menu gp-set-projects">
        <p className="gp-set-projects__hint">Unticked projects get no reminders and stay out of the summary.</p>
        {projects.map((p) => (
          <label key={p.id} className="gp-set-projects__item">
            <input type="checkbox" checked={!out.has(p.id)} onChange={(e) => toggle(p.id, e.currentTarget.checked)} />
            <span className="gp-set-projects__dot" style={{ background: p.color ?? 'var(--gp-text3)' }} aria-hidden="true" />
            <span dir="auto">{p.name}</span>
          </label>
        ))}
        {projects.length === 0 && <p className="gp-set-projects__hint">No active projects</p>}
      </Popover>
    </>
  );
}

const dailyOff = (s: { notify_daily: boolean }) => !s.notify_daily;

export const notificationsRows: RowDef[] = [
  toggle('notify_daily', 'Reminders & daily summary', 'Reminders & daily summary', 'bell', '#E5484D', ['remind', 'due', 'digest', 'summary', 'morning', 'daily']),
  {
    id: 'notify_time',
    page: 'notifications',
    part: 'Reminders & daily summary',
    label: 'Send at',
    keywords: ['remind', 'time', 'morning', 'summary', 'digest'],
    icon: 'clock',
    tile: '#E8800F',
    tooltip: 'Reminders, the summary and overdue alerts go out at this time',
    disabled: (s) => !s.notify_daily && !s.notify_overdue,
    render: (c) => <TimeField label="Send at" value={c.s.notify_time} disabled={c.disabled} onSave={(v) => void c.save({ notify_time: v })} />,
  },
  {
    id: 'notify_due',
    page: 'notifications',
    part: 'Reminders & daily summary',
    label: 'Remind about',
    keywords: ['remind', 'due', 'deadline', 'day before'],
    icon: 'calendar',
    tile: '#2F6BF0',
    disabled: dailyOff,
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
  {
    id: 'notify_excluded_projects',
    page: 'notifications',
    part: 'Reminders & daily summary',
    label: 'Projects',
    keywords: ['project', 'exclude', 'mute', 'quiet', 'include'],
    icon: 'folder',
    tile: '#2E9E58',
    disabled: dailyOff,
    render: (c) => <ProjectsPicker c={c} />,
  },
  toggle('notify_overdue', 'Overdue tasks', 'Alerts', 'warning', '#E5484D', ['late', 'overdue', 'missed']),
  toggle('notify_review', 'Tasks ready for review', 'Alerts', 'checkCircle', '#2E9E58', ['review', 'agent', 'ai']),
  { ...toggle('notify_follow_focus', 'Follow Focus mode', 'Focus', 'moon', '#5B5BD6', ['focus', 'do not disturb']), hidden: () => true },
];
