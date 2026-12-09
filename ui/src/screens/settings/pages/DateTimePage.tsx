import { useEffect, useState } from 'react';
import type { WeekStart } from '../../../../../src/clock';
import { useSettings } from '../../../api/hooks';
import type { PublicSettings } from '../../../api/types';
import { fmtPattern, fmtTime, resolvePrefs } from '../../../lib/format';
import { RowPanel, SettingRow, useSaveSettings } from '../rows';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const FIRST: Record<WeekStart, number> = { sun: 0, mon: 1, sat: 6 };

function zoned(now: Date, zone: string): Date {
  try {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
        .formatToParts(now)
        .map((x) => [x.type, Number(x.value)]),
    );
    return new Date(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!);
  } catch {
    return now;
  }
}

function useMinute(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setTimeout(
      function tick() {
        setNow(new Date());
      },
      60_000 - (Date.now() % 60_000),
    );
    return () => clearTimeout(t);
  }, [now]);
  return now;
}

function ClockCard({ s }: { s: PublicSettings }) {
  const now = zoned(useMinute(), s.time_zone);
  const prefs = resolvePrefs(s.date_format, s.time_format);
  return (
    <div className="gp-set-clock" data-testid="clock-card">
      <span className="gp-set-clock__time num">{`${DAY_NAMES[now.getDay()]} ${fmtPattern(now, prefs.dateFormat!)} · ${fmtTime(now, prefs.timeFormat)}`}</span>
      <span className="gp-set-clock__zone">{s.time_zone}</span>
    </div>
  );
}

function WorkingDays({ s }: { s: PublicSettings }) {
  const [error, setError] = useState('');
  const save = useSaveSettings(setError);
  const now = zoned(new Date(), s.time_zone);
  const first = FIRST[s.week_start as WeekStart] ?? 1;
  const order = Array.from({ length: 7 }, (_, i) => (first + i) % 7);
  const startOfWeek = new Date(now);
  startOfWeek.setDate(now.getDate() - ((now.getDay() - first + 7) % 7));
  const on = new Set(s.working_days);
  const toggle = (d: number) => {
    if (on.has(d) && on.size === 1) return;
    const next = on.has(d) ? s.working_days.filter((x) => x !== d) : [...s.working_days, d];
    void save({ working_days: [...next].sort((a, b) => a - b) });
  };
  return (
    <section className="gp-set-group" aria-label="Working days">
      <h3 className="gp-set-group__title">Working days</h3>
      <div className="gp-set-days" role="group" aria-label="Working days">
        {order.map((d, i) => {
          const date = new Date(startOfWeek);
          date.setDate(startOfWeek.getDate() + i);
          const working = on.has(d);
          return (
            <button
              key={d}
              type="button"
              data-day={d}
              className={`gp-set-day${working ? ' is-on' : ''}`}
              aria-pressed={working}
              aria-label={`${DAY_NAMES[d]}, ${working ? 'working day' : 'day off'}`}
              aria-disabled={working && on.size === 1 ? true : undefined}
              onClick={() => toggle(d)}
            >
              {DAY_NAMES[d]}
              <span className="gp-set-day__num num">{date.getDate()}</span>
              {date.toDateString() === now.toDateString() && <span className="gp-set-day__today" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      {error && (
        <p className="gp-set-row__error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

export function DateTimePage() {
  const s = useSettings().data;
  if (!s) return null;
  return (
    <>
      <ClockCard s={s} />
      <WorkingDays s={s} />
      <RowPanel title="Formats">
        <SettingRow id="week_start" />
        <SettingRow id="date_format" />
        <SettingRow id="time_format" />
        <SettingRow id="time_zone" />
        <SettingRow id="show_weekends" />
      </RowPanel>
    </>
  );
}
