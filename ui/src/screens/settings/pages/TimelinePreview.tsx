import type { CSSProperties } from 'react';
import type { PublicSettings } from '../../../api/types';
import { barColours, type BarColour, type BarLabels, type TLBar } from '../../../timeline/Timeline';

const BARS: (TLBar & { x: number; w: number })[] = [
  { id: 'p1', kind: 'task', label: 'Recipes core', start: '', end: '', fill: '#3FA796', strip: '#3FA796', progress: 60, risk: false, draggable: false, status: 'doing', x: 18, w: 150 },
  { id: 'p2', kind: 'task', label: 'README', start: '', end: '', fill: '#B66AD0', strip: '#B66AD0', progress: 100, risk: false, draggable: false, status: 'done', x: 60, w: 84 },
  { id: 'p3', kind: 'task', label: 'npm release', start: '', end: '', fill: '#D9892B', strip: '#D9892B', progress: 0, risk: true, draggable: false, status: 'todo', x: 150, w: 110 },
];

export function TimelinePreview({ s }: { s: PublicSettings }) {
  const labels = s.bar_labels as BarLabels;
  const days = Array.from({ length: 22 }, (_, i) => i * 14);
  return (
    <div className="gp-set-tlprev" data-testid="timeline-preview" aria-hidden="true">
      {s.grid_lines === 'days' && days.map((x) => <span key={`d${x}`} className="tl-dayline" style={{ left: x }} />)}
      {s.grid_lines !== 'none' && [0, 98, 196, 294].map((x) => <span key={`w${x}`} className="gp-set-tlprev__week" style={{ left: x }} />)}
      {s.today_line && <span className="tl-today-line gp-set-tlprev__today" style={{ left: 128 }} />}
      {BARS.map((b, i) => {
        const tint = barColours(b, s.bar_colour as BarColour);
        return (
          <div key={b.id} className="gp-set-tlprev__row" style={{ top: 12 + i * 26 }}>
            <span className="gp-set-tlprev__bar" style={{ left: b.x, width: b.w, '--bar-fill': tint.fill, '--bar-strip': tint.strip } as CSSProperties}>
              {labels === 'inside' && <span data-label>{b.label}</span>}
            </span>
            {labels === 'beside' && (
              <span data-label className="gp-set-tlprev__out" style={{ left: b.x + b.w + 6 }}>
                {b.label}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
