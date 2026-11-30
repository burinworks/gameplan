import { BAR_H, ROW_PITCH, roundedPath, routeLink } from '../lib/timeline';

export interface ArrowPos {
  x: number;
  w: number;
  y: number;
}

export interface ArrowLink {
  fromId: string;
  toId: string;
  bad: boolean;
}

const CHEVRON = 7;

/** Dependency arrows, drawn in plane coordinates (x from the first day, y from the first row). */
export function Arrows({
  links,
  pos,
  width,
  height,
  pitch = ROW_PITCH,
  barH = BAR_H,
  pending,
  risks = [],
  focusId,
}: {
  links: ArrowLink[];
  pos: Map<string, ArrowPos>;
  width: number;
  height: number;
  /** Row pitch, for routing a link between bars on the same line. */
  pitch?: number;
  /** Bar height, for links that enter a bar's top or bottom edge. */
  barH?: number;
  pending?: { fromId: string; x: number; y: number; target: string | null } | null;
  /** Dashed risk lines (precomputed paths) from a bar that runs past its milestone to the diamond. */
  risks?: { id: string; d: string }[];
  /** The selected task: arrows touching it use `arrow`, the rest `arrowDim`. Unset → every arrow uses `arrow`. */
  focusId?: string;
}) {
  const from = pending ? pos.get(pending.fromId) : undefined;
  return (
    <svg className="tl-arrows" width={width} height={height} aria-hidden="true">
      {risks.map((r) => (
        <path
          key={`risk:${r.id}`}
          className="tl-riskline"
          data-risk-line={r.id}
          d={r.d}
          stroke="var(--gp-risk)"
          strokeWidth={1.3}
          strokeDasharray="3 3"
          strokeLinejoin="round"
          fill="none"
        />
      ))}
      {links.map((l) => {
        const a = pos.get(l.fromId);
        const b = pos.get(l.toId);
        if (!a || !b) return null;
        const touches = !focusId || l.fromId === focusId || l.toId === focusId;
        const stroke = l.bad ? 'var(--gp-risk)' : touches ? 'var(--gp-arrow)' : 'var(--gp-arrowDim)';
        const { pts, head } = routeLink({ x2: a.x + a.w, y: a.y }, { x1: b.x, y: b.y }, pitch, barH);
        const [tx, ty] = pts[pts.length - 1]!;
        const back = CHEVRON * 0.7;
        const half = CHEVRON / 2;
        const headD =
          head === 'right'
            ? `M${tx - back} ${ty - half} L${tx} ${ty} L${tx - back} ${ty + half}`
            : head === 'down'
              ? `M${tx - half} ${ty - back} L${tx} ${ty} L${tx + half} ${ty - back}`
              : `M${tx - half} ${ty + back} L${tx} ${ty} L${tx + half} ${ty + back}`;
        return (
          <g key={`${l.fromId}>${l.toId}`} data-link={`${l.fromId}>${l.toId}`} data-bad={l.bad || undefined}>
            <path
              d={roundedPath(pts, 4)}
              stroke={stroke}
              strokeWidth={1.3}
              strokeLinejoin="round"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d={headD}
              stroke={stroke}
              strokeWidth={1.3}
              strokeLinejoin="round"
              strokeLinecap="round"
              fill="none"
            />
          </g>
        );
      })}
      {pending && from && (
        <line
          className="tl-link-preview"
          x1={from.x + from.w}
          y1={from.y}
          x2={pending.x}
          y2={pending.y}
          stroke="var(--gp-accent)"
          strokeWidth={1.3}
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}
