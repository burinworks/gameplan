import { useEffect, useRef, useState } from 'react';
import type { PublicSettings } from '../../../api/types';
import { accentIconSvg, darkIconSvg } from '../../../shell/appIcon';
import { applyTheme, themeFrom } from '../../../theme';
import { ColourPicker, Segmented, Toggle, Tooltip } from '../../../ui';
import type { RowCtx, RowDef, SettingsBody } from './types';

export const ACCENTS = [
  { name: 'Blue', hex: '#2F6BF0' },
  { name: 'Indigo', hex: '#5B5BD6' },
  { name: 'Purple', hex: '#8E5CE6' },
  { name: 'Orchid', hex: '#B66AD0' },
  { name: 'Pink', hex: '#D6409F' },
  { name: 'Red', hex: '#E5484D' },
  { name: 'Orange', hex: '#E8800F' },
  { name: 'Amber', hex: '#D9892B' },
  { name: 'Yellow', hex: '#C9A100' },
  { name: 'Green', hex: '#2E9E58' },
  { name: 'Teal', hex: '#3FA796' },
  { name: 'Cyan', hex: '#1E96AC' },
  { name: 'Graphite', hex: '#3a3a3f' },
];

const THEMES = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const;

type ThemeKey = 'appearance' | 'accent' | 'text_size' | 'compact' | 'reduce_motion' | 'transparency';

export function saveTheme(c: Pick<RowCtx, 's' | 'save'>, body: Pick<SettingsBody, ThemeKey>) {
  const next = { ...c.s, ...body } as PublicSettings;
  applyTheme(themeFrom(next));
  void c.save(body).then((ok) => ok || applyTheme(themeFrom(c.s)));
}

function Thumb({ mode }: { mode: 'light' | 'dark' }) {
  return (
    <span className={`gp-set-thumb gp-set-thumb--${mode}`} aria-hidden="true">
      <span className="gp-set-thumb__side" />
      <span className="gp-set-thumb__card">
        <span />
        <span />
        <span />
      </span>
    </span>
  );
}

export function ThemePicker(c: Pick<RowCtx, 's' | 'save'>) {
  return (
    <div className="gp-set-themes" role="radiogroup" aria-label="Theme">
      {THEMES.map((t) => (
        <button
          key={t.value}
          type="button"
          role="radio"
          aria-checked={c.s.appearance === t.value}
          className="gp-set-theme"
          onClick={() => saveTheme(c, { appearance: t.value })}
        >
          <span className="gp-set-theme__pic">
            {t.value === 'system' ? (
              <span className="gp-set-thumb-split">
                <Thumb mode="light" />
                <Thumb mode="dark" />
              </span>
            ) : (
              <Thumb mode={t.value} />
            )}
          </span>
          <span className="gp-set-theme__label">{t.label}</span>
        </button>
      ))}
    </div>
  );
}

const APP_ICONS = [
  { value: 'default', label: 'Default' },
  { value: 'dark', label: 'Dark' },
  { value: 'accent', label: 'Accent' },
] as const;
export const APP_ICON_TIP = "The Dock shows the standard icon while Gameplan isn't running";
const DEFAULT_PLATE = 'linear-gradient(#5b8ff8, #2050c8)';

function IconTile({ kind, accent }: { kind: string; accent: string }) {
  if (kind === 'default') return <span className="gp-set-icon__pic" style={{ background: DEFAULT_PLATE }} aria-hidden="true"><IconBars /></span>;
  const svg = kind === 'dark' ? darkIconSvg() : accentIconSvg(accent);
  return <img className="gp-set-icon__img" alt="" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`} />;
}

function IconBars() {
  return (
    <svg viewBox="100 100 824 824" width="100%" height="100%" aria-hidden="true">
      <g fill="#fff">
        <rect x="250" y="318" width="330" height="92" rx="46" />
        <rect x="388" y="466" width="386" height="92" rx="46" fillOpacity="0.85" />
        <rect x="310" y="614" width="250" height="92" rx="46" fillOpacity="0.7" />
      </g>
    </svg>
  );
}

export function AppIconPicker(c: Pick<RowCtx, 's' | 'save'>) {
  return (
    <div className="gp-set-icons" role="radiogroup" aria-label="App icon">
      {APP_ICONS.map((t) => (
        <button
          key={t.value}
          type="button"
          role="radio"
          aria-checked={c.s.app_icon === t.value}
          className="gp-set-theme gp-set-icon"
          onClick={() => c.s.app_icon !== t.value && void c.save({ app_icon: t.value })}
        >
          <IconTile kind={t.value} accent={c.s.accent} />
          <span className="gp-set-theme__label">{t.label}</span>
        </button>
      ))}
    </div>
  );
}

export function AccentStrip(c: Pick<RowCtx, 's' | 'save'>) {
  const cur = c.s.accent.toLowerCase();
  const custom = !ACCENTS.some((a) => a.hex.toLowerCase() === cur);
  return (
    <div className="gp-set-swatches" role="radiogroup" aria-label="Accent colour">
      {ACCENTS.map((a) => (
        <Tooltip key={a.hex} label={a.name}>
          <button
            type="button"
            role="radio"
            aria-checked={cur === a.hex.toLowerCase()}
            aria-label={a.name}
            className="gp-set-swatch"
            style={{ background: a.hex, color: a.hex }}
            onClick={() => saveTheme(c, { accent: a.hex })}
          />
        </Tooltip>
      ))}
      <span className={`gp-set-swatch-custom${custom ? ' is-on' : ''}`}>
        <ColourPicker label="Custom colour" value={c.s.accent} onChange={(hex) => saveTheme(c, { accent: hex })} />
      </span>
    </div>
  );
}

function GlassSlider(c: Pick<RowCtx, 's' | 'save'>) {
  const input = useRef<HTMLInputElement>(null);
  const [v, setV] = useState(c.s.transparency);
  const latest = useRef(c);
  latest.current = c;
  useEffect(() => setV(c.s.transparency), [c.s.transparency]);
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    const commit = () => {
      const n = Number(el.value);
      if (n !== latest.current.s.transparency) saveTheme(latest.current, { transparency: n });
    };
    el.addEventListener('change', commit);
    return () => el.removeEventListener('change', commit);
  }, []);
  return (
    <span className="gp-set-slider">
      <span>Solid</span>
      <input
        ref={input}
        type="range"
        min={0}
        max={100}
        step={5}
        aria-label="Window transparency"
        value={v}
        onChange={(e) => {
          const n = Number(e.currentTarget.value);
          setV(n);
          applyTheme(themeFrom({ ...c.s, transparency: n }));
        }}
      />
      <span>Glass</span>
    </span>
  );
}

export const appearanceRows: RowDef[] = [
  {
    id: 'appearance',
    page: 'appearance',
    label: 'Theme',
    keywords: ['dark mode', 'light', 'night', 'appearance'],
    icon: 'contrast',
    tile: '#2F6BF0',
    render: (c) => (
      <Segmented
        label="Theme"
        value={c.s.appearance as 'system' | 'light' | 'dark'}
        options={THEMES.map((t) => ({ ...t }))}
        onChange={(v) => saveTheme(c, { appearance: v })}
      />
    ),
  },
  {
    id: 'accent',
    page: 'appearance',
    label: 'Accent colour',
    keywords: ['color', 'colour', 'highlight', 'tint'],
    icon: 'swatch',
    tile: '#D6409F',
    render: (c) => <AccentStrip {...c} />,
  },
  {
    id: 'text_size',
    page: 'appearance',
    part: 'Window',
    label: 'Text size',
    keywords: ['font', 'bigger', 'smaller', 'zoom'],
    icon: 'text',
    tile: '#2F6BF0',
    render: (c) => (
      <Segmented
        label="Text size"
        value={c.s.text_size as 's' | 'm' | 'l'}
        options={[
          { value: 's', label: 'Small' },
          { value: 'm', label: 'Medium' },
          { value: 'l', label: 'Large' },
        ]}
        onChange={(v) => saveTheme(c, { text_size: v })}
      />
    ),
  },
  {
    id: 'compact',
    page: 'appearance',
    part: 'Window',
    label: 'Compact mode',
    keywords: ['density', 'dense', 'spacing'],
    icon: 'lines',
    tile: '#5F6670',
    render: (c) => <Toggle label="Compact mode" checked={c.s.compact} onChange={(v) => saveTheme(c, { compact: v })} />,
  },
  {
    id: 'reduce_motion',
    page: 'appearance',
    part: 'Window',
    label: 'Reduce motion',
    keywords: ['animation', 'motion', 'accessibility'],
    icon: 'pulse',
    tile: '#8E5CE6',
    render: (c) => (
      <Segmented
        label="Reduce motion"
        value={c.s.reduce_motion as 'system' | 'on' | 'off'}
        options={[
          { value: 'system', label: 'System' },
          { value: 'on', label: 'On' },
          { value: 'off', label: 'Off' },
        ]}
        onChange={(v) => saveTheme(c, { reduce_motion: v })}
      />
    ),
  },
  {
    id: 'transparency',
    page: 'appearance',
    part: 'Window',
    label: 'Window transparency',
    keywords: ['glass', 'blur', 'opacity', 'translucent'],
    icon: 'layers',
    tile: '#1E96AC',
    tooltip: 'macOS Reduce transparency makes the window solid',
    render: (c) => <GlassSlider {...c} />,
  },
  {
    id: 'bar_labels',
    page: 'appearance',
    part: 'Timeline',
    label: 'Bar labels',
    keywords: ['label', 'name', 'title'],
    icon: 'tag',
    tile: '#E8800F',
    render: (c) => (
      <Segmented
        label="Bar labels"
        value={c.s.bar_labels as 'inside' | 'beside' | 'hidden'}
        options={[{ value: 'inside', label: 'Inside' }, { value: 'beside', label: 'Beside' }, { value: 'hidden', label: 'Hidden' }]}
        onChange={(v) => c.set('bar_labels', v)}
      />
    ),
  },
  {
    id: 'bar_colour',
    page: 'appearance',
    part: 'Timeline',
    label: 'Colour bars by',
    keywords: ['color', 'colour', 'status'],
    icon: 'palette',
    tile: '#D6409F',
    render: (c) => (
      <Segmented
        label="Colour bars by"
        value={c.s.bar_colour as 'project' | 'status' | 'accent'}
        options={[{ value: 'project', label: 'Project' }, { value: 'status', label: 'Status' }, { value: 'accent', label: 'Accent' }]}
        onChange={(v) => c.set('bar_colour', v)}
      />
    ),
  },
  {
    id: 'grid_lines',
    page: 'appearance',
    part: 'Timeline',
    label: 'Gridlines',
    keywords: ['grid', 'lines', 'columns'],
    icon: 'grid',
    tile: '#8E8E93',
    render: (c) => (
      <Segmented
        label="Gridlines"
        value={c.s.grid_lines as 'none' | 'weeks' | 'days'}
        options={[{ value: 'none', label: 'None' }, { value: 'weeks', label: 'Weeks' }, { value: 'days', label: 'Days' }]}
        onChange={(v) => c.set('grid_lines', v)}
      />
    ),
  },
  {
    id: 'today_line',
    page: 'appearance',
    part: 'Timeline',
    label: 'Show today line',
    keywords: ['today', 'now', 'marker'],
    icon: 'todayLine',
    tile: '#E5484D',
    render: (c) => <Toggle label="Show today line" checked={c.s.today_line} onChange={(v) => c.set('today_line', v)} />,
  },
  {
    id: 'timeline_zoom',
    page: 'appearance',
    part: 'Timeline',
    label: 'Default zoom',
    keywords: ['zoom', 'scale', 'day', 'week', 'month'],
    icon: 'zoom',
    tile: '#5B5BD6',
    render: (c) => (
      <Segmented
        label="Default zoom"
        value={c.s.timeline_zoom as 'day' | 'week' | 'month'}
        options={[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]}
        onChange={(v) => c.set('timeline_zoom', v)}
      />
    ),
  },
  {
    id: 'app_icon',
    page: 'appearance',
    part: 'App icon',
    label: 'App icon',
    keywords: ['dock', 'icon', 'logo'],
    icon: 'appIcon',
    tile: '#5B5BD6',
    tooltip: APP_ICON_TIP,
    render: (c) => (
      <Segmented label="App icon" value={c.s.app_icon as 'default' | 'dark' | 'accent'} options={APP_ICONS.map((t) => ({ ...t }))} onChange={(v) => c.set('app_icon', v)} />
    ),
  },
];
