import { type WeekStart } from '../../../../../src/clock';
import { DATE_FORMATS, fmtPattern, systemDatePattern } from '../../../lib/format';
import { Segmented, Select, Toggle } from '../../../ui';
import { TimeZoneSelect } from '../../../ui/TimeZoneSelect';
import type { RowDef } from './types';

const SAMPLE_DAY = new Date(2026, 11, 31);

export const dateTimeRows: RowDef[] = [
  {
    id: 'week_start',
    page: 'date-time',
    part: 'Formats',
    label: 'First day of week',
    keywords: ['week starts', 'monday', 'sunday', 'calendar'],
    icon: 'calendar',
    tile: '#E8800F',
    render: (c) => (
      <Segmented
        label="First day of week"
        value={c.s.week_start as WeekStart}
        options={[
          { value: 'mon', label: 'Monday' },
          { value: 'sun', label: 'Sunday' },
          { value: 'sat', label: 'Saturday' },
        ]}
        onChange={(v) => c.set('week_start', v)}
      />
    ),
  },
  {
    id: 'date_format',
    page: 'date-time',
    part: 'Formats',
    label: 'Date format',
    keywords: ['dates', 'day month year'],
    icon: 'hash',
    tile: '#8E8E93',
    render: (c) => (
      <Select
        label="Date format"
        align="end"
        value={c.s.date_format}
        options={[
          { value: 'system', label: `System (${fmtPattern(SAMPLE_DAY, systemDatePattern())})` },
          ...DATE_FORMATS.map((f) => ({ value: f, label: fmtPattern(SAMPLE_DAY, f) })),
        ]}
        onChange={(v) => c.set('date_format', v)}
      />
    ),
  },
  {
    id: 'time_format',
    page: 'date-time',
    part: 'Formats',
    label: 'Time format',
    keywords: ['clock', '24-hour', '12-hour', 'am pm'],
    icon: 'clock',
    tile: '#2F6BF0',
    render: (c) => (
      <Segmented
        label="Time format"
        value={c.s.time_format as 'system' | '24h' | '12h'}
        options={[
          { value: 'system', label: 'System' },
          { value: '24h', label: '24-hour' },
          { value: '12h', label: '12-hour' },
        ]}
        onChange={(v) => c.set('time_format', v)}
      />
    ),
  },
  {
    id: 'time_zone',
    page: 'date-time',
    part: 'Formats',
    label: 'Time zone',
    keywords: ['timezone', 'zone', 'utc', 'city'],
    icon: 'globe',
    tile: '#1E96AC',
    render: (c) => <TimeZoneSelect label="Time zone" value={c.s.time_zone} onChange={(v) => c.set('time_zone', v)} />,
  },
  {
    id: 'show_weekends',
    page: 'date-time',
    part: 'Formats',
    label: 'Show non-working days',
    keywords: ['weekend', 'days off', 'shade'],
    icon: 'eye',
    tile: '#5F6670',
    render: (c) => <Toggle label="Show non-working days" checked={c.s.show_weekends} onChange={(v) => c.set('show_weekends', v)} />,
  },
];
