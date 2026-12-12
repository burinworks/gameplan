import { useEffect, useRef, useState } from 'react';
import type { PublicSettings } from '../../../api/types';
import { accentIconSvg, darkIconSvg } from '../../../shell/appIcon';
import { native } from '../../../shell/native';
import { applyUiZoom, scaleIndex, UI_SCALES } from '../../../lib/uiScale';
import { applyTheme, themeFrom, windowOpacity } from '../../../theme';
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

type ThemeKey = 'appearance' | 'accent' | 'reduce_motion' | 'window_opacity';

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
      <ColourPicker label="Custom colour" buttonClassName="gp-set-swatch gp-set-swatch--custom" highlighted={custom} value={c.s.accent} onChange={(hex) => saveTheme(c, { accent: hex })} />
    </div>
  );
}

function TextSizeSlider(c: Pick<RowCtx, 's' | 'save'>) {
  const input = useRef<HTMLInputElement>(null);
  const [i, setI] = useState(scaleIndex(c.s.ui_scale));
  const latest = useRef(c);
  latest.current = c;
  useEffect(() => setI(scaleIndex(c.s.ui_scale)), [c.s.ui_scale]);
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    const commit = () => {
      const n = UI_SCALES[Number(el.value)]!;
      if (n !== latest.current.s.ui_scale) void latest.current.save({ ui_scale: n });
    };
    el.addEventListener('change', commit);
    return () => el.removeEventListener('change', commit);
  }, []);
  const pct = UI_SCALES[i]!;
  return (
    <span className="gp-set-slider gp-set-textsize">
      <span className="gp-set-textsize__a" aria-hidden="true">
        A
      </span>
      <input
        ref={input}
        type="range"
        min={0}
        max={UI_SCALES.length - 1}
        step={1}
        list="gp-text-size-ticks"
        aria-label="Text size"
        aria-valuetext={`${pct}%`}
        value={i}
        onChange={(e) => {
          const n = Number(e.currentTarget.value);
          setI(n);
          applyUiZoom(UI_SCALES[n]!);
        }}
      />
      <datalist id="gp-text-size-ticks">
        {UI_SCALES.map((_, k) => (
          <option key={k} value={k} />
        ))}
      </datalist>
      <span className="gp-set-textsize__a gp-set-textsize__a--big" aria-hidden="true">
        A
      </span>
      <span className="gp-set-slider__value">{pct}%</span>
      <button
        type="button"
        className="gp-set__btn gp-set-textsize__reset"
        aria-label="Reset text size"
        disabled={pct === 100}
        onClick={() => {
          setI(scaleIndex(100));
          applyUiZoom(100);
          void c.save({ ui_scale: 100 });
        }}
      >
        Reset
      </button>
    </span>
  );
}

function GlassSlider(c: Pick<RowCtx, 's' | 'save'>) {
  const input = useRef<HTMLInputElement>(null);
  const [v, setV] = useState(c.s.window_opacity);
  const latest = useRef(c);
  latest.current = c;
  useEffect(() => setV(c.s.window_opacity), [c.s.window_opacity]);
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    const commit = () => {
      const n = Number(el.value);
      if (n !== latest.current.s.window_opacity) saveTheme(latest.current, { window_opacity: n });
    };
    el.addEventListener('change', commit);
    return () => el.removeEventListener('change', commit);
  }, []);
  return (
    <span className="gp-set-slider">
      <span>Glass</span>
      <input
        ref={input}
        type="range"
        min={30}
        max={80}
        step={5}
        aria-label="Window opacity"
        value={v}
        onChange={(e) => {
          const n = Number(e.currentTarget.value);
          setV(n);
          const t = themeFrom({ ...c.s, window_opacity: n });
          applyTheme(t);
          void native.setWindowOpacity(windowOpacity(t));
        }}
      />
      <span>Solid</span>
      <span className="gp-set-slider__value">{v}%</span>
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
    tooltip: 'Scales everything in the window. ⌘+ and ⌘− also work',
    render: (c) => <TextSizeSlider {...c} />,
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
    id: 'window_opacity',
    page: 'appearance',
    part: 'Window',
    label: 'Window opacity',
    keywords: ['glass', 'blur', 'opacity', 'translucent', 'transparency'],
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
        value={c.s.grid_lines as 'weeks' | 'days'}
        options={[{ value: 'weeks', label: 'Weeks' }, { value: 'days', label: 'Days' }]}
        onChange={(v) => c.set('grid_lines', v)}
      />
    ),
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
