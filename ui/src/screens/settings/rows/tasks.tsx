import { useEffect, useState } from 'react';
import { Segmented } from '../../../ui';
import type { RowCtx, RowDef } from './types';

const PRESETS = [1, 7, 14];
const clampDays = (n: number) => Math.max(1, Math.min(365, Math.round(n)));

function MiniBar({ days }: { days: number }) {
  return (
    <span className="gp-set-dur__grid" aria-hidden="true">
      {Array.from({ length: 14 }, (_, i) => (
        <span key={i} className={i < days ? 'is-on' : ''} />
      ))}
    </span>
  );
}

export function DurationPicker({ s, save }: Pick<RowCtx, 's' | 'save'>) {
  const value = s.default_task_days;
  const [custom, setCustom] = useState(!PRESETS.includes(value));
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const isCustom = custom || !PRESETS.includes(value);
  const commit = (n: number) => {
    const v = clampDays(n);
    setDraft(String(v));
    if (v !== value) void save({ default_task_days: v });
  };
  return (
    <div className="gp-set-dur" role="radiogroup" aria-label="Default task duration">
      {PRESETS.map((d) => (
        <button
          key={d}
          type="button"
          role="radio"
          aria-checked={!isCustom && value === d}
          className="gp-set-dur__card"
          onClick={() => {
            setCustom(false);
            if (d !== value) void save({ default_task_days: d });
          }}
        >
          <MiniBar days={d} />
          <span>{d === 1 ? '1 day' : `${d} days`}</span>
        </button>
      ))}
      <div className={`gp-set-dur__card gp-set-dur__card--custom${isCustom ? ' is-on' : ''}`}>
        <span className="gp-set-dur__step">
          <button type="button" aria-label="Fewer days" disabled={value <= 1} onClick={() => (setCustom(true), commit(value - 1))}>
            −
          </button>
          <input
            type="number"
            min={1}
            max={365}
            aria-label="Custom duration in days"
            className="num"
            value={draft}
            onFocus={() => setCustom(true)}
            onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ''))}
            onBlur={() => draft && commit(Number(draft))}
            onKeyDown={(e) => e.key === 'Enter' && draft && commit(Number(draft))}
          />
          <button type="button" aria-label="More days" disabled={value >= 365} onClick={() => (setCustom(true), commit(value + 1))}>
            +
          </button>
        </span>
        <button type="button" role="radio" aria-checked={isCustom} className="gp-set-dur__custom" onClick={() => setCustom(true)}>
          Custom
        </button>
      </div>
    </div>
  );
}

export const tasksRows: RowDef[] = [
  {
    id: 'default_task_days',
    page: 'general',
    label: 'Default task duration',
    keywords: ['length', 'new task', 'days', 'duration'],
    icon: 'duration',
    tile: '#2E9E58',
    render: (c) => (
      <Segmented
        label="Default task duration"
        value={String(PRESETS.includes(c.s.default_task_days) ? c.s.default_task_days : 'custom') as '1' | '7' | '14' | 'custom'}
        options={[
          { value: '1', label: '1 day' },
          { value: '7', label: '7 days' },
          { value: '14', label: '14 days' },
          ...(PRESETS.includes(c.s.default_task_days) ? [] : [{ value: 'custom' as const, label: `${c.s.default_task_days} days` }]),
        ]}
        onChange={(v) => v !== 'custom' && c.set('default_task_days', Number(v))}
      />
    ),
  },
  {
    id: 'rescheduled_days',
    page: 'general',
    part: 'Home & Inbox',
    label: 'Rescheduled on Home',
    keywords: ['rescheduled', 'slipped', 'home'],
    icon: 'history',
    tile: '#5B5BD6',
    tooltip: 'Home lists tasks rescheduled within this many days',
    render: (c) => (
      <Segmented
        label="Rescheduled on Home"
        value={String(c.s.rescheduled_days) as '7' | '14' | '30'}
        options={[
          { value: '7', label: '7 days' },
          { value: '14', label: '14 days' },
          { value: '30', label: '30 days' },
        ]}
        onChange={(v) => c.set('rescheduled_days', Number(v))}
      />
    ),
  },
  {
    id: 'inbox_clear_days',
    page: 'general',
    part: 'Home & Inbox',
    label: 'Clear done Inbox items',
    keywords: ['clean up', 'delete', 'triaged', 'inbox', 'remove', 'completed'],
    icon: 'inbox',
    tile: '#2F6BF0',
    tooltip: 'Removes triaged Inbox items after this many days',
    render: (c) => (
      <Segmented
        label="Clear done Inbox items"
        value={String(c.s.inbox_clear_days) as '0' | '7' | '30'}
        options={[
          { value: '0', label: 'Never' },
          { value: '7', label: '7 days' },
          { value: '30', label: '30 days' },
        ]}
        onChange={(v) => c.set('inbox_clear_days', Number(v))}
      />
    ),
  },
];
