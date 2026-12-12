import { useMemo, useRef, useState } from 'react';
import { matchZone, zoneOption, zoneOptions, type ZoneOption } from '../lib/timezones';
import { Icon } from './Icon';
import { Popover } from './Popover';

const SYSTEM = '__system__';

const systemZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function TimeZoneSelect({ value, onChange, label }: { value: string; onChange: (zone: string) => void; label: string }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const now = useMemo(() => new Date(), [open]);
  const all = useMemo(() => (open ? zoneOptions(now) : []), [open, now]);
  const current = useMemo(() => zoneOption(value, now), [value, now]);
  const list: (ZoneOption | typeof SYSTEM)[] = q.trim()
    ? all.filter((z) => z.id !== value && matchZone(q, z)).slice(0, 80)
    : [current, SYSTEM, ...all.filter((z) => z.id !== value).slice(0, 80)];
  if (q.trim() && matchZone(q, current)) list.unshift(current);

  const choose = (zone: string) => {
    setOpen(false);
    setQ('');
    btn.current?.focus();
    if (zone !== value) onChange(zone);
  };

  return (
    <>
      <button ref={btn} type="button" className="gp-select" aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${value}`} onClick={() => setOpen((o) => !o)}>
        <span className="gp-select__label">{value}</span>
        <span className="gp-select__chev">
          <Icon name="chevronDown" size={12} />
        </span>
      </button>
      <Popover open={open} onClose={() => (setOpen(false), setQ(''))} anchor={btn} label={label} role="dialog" align="end" gap={6} focus="input" className="gp-menu gp-tz">
        <input
          type="search"
          role="searchbox"
          aria-label="Search time zones"
          placeholder="City, country or offset"
          className="gp-tz__search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              const first = list[0];
              if (first) choose(first === SYSTEM ? systemZone() : first.id);
            }
          }}
        />
        <div className="gp-tz__list" role="listbox" aria-label={label}>
          {list.map((z) =>
            z === SYSTEM ? (
              <button key={SYSTEM} type="button" role="option" aria-selected={false} className="gp-tz__item gp-tz__item--system" onClick={() => choose(systemZone())}>
                Use system time zone
              </button>
            ) : (
              <button key={z.id} type="button" role="option" aria-selected={z.id === value} className="gp-tz__item" onClick={() => choose(z.id)}>
                <span className="gp-tz__city">{z.city}</span>
                <span className="gp-tz__meta">{`${z.country || z.region} · UTC${z.offset}`}</span>
              </button>
            ),
          )}
          {list.length === 0 && <p className="gp-tz__empty">No time zones match</p>}
        </div>
      </Popover>
    </>
  );
}
