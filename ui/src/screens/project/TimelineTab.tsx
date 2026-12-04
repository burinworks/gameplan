import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { useAddDependency, useProject, useReschedule, useSettings } from '../../api/hooks';
import type { TreeTask } from '../../api/types';
import { today as todayStr } from '../../app/today';
import { areaColour } from '../../lib/areaColour';
import { fmtDate } from '../../lib/format';
import { useSearch } from 'wouter';
import { parsePane } from '../../app/routes';
import { usePaneNav } from '../../pane/Pane';
import { weekStartOf, type Zoom } from '../../lib/timeline';
import { useDraftBar } from '../../pane/draftBar';
import { onCentreRequest } from '../../timeline/focus';
import { DEFAULT_VIEW, matchesView, type ProjectView } from './Filters';
import { Timeline, type TimelineHandle, type TLBar, type TLGroup, type TLLink, type TLRow } from '../../timeline/Timeline';
import { TimelineEmpty } from '../../timeline/TimelineEmpty';
import { Button } from '../../ui';

export type GroupBy = 'milestone' | 'area';

const DAY_MS = 86_400_000;
const NO_AREA = 'no-area';

function addDays(d: string, n: number): string {
  const [y = 0, m = 1, day = 1] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, day) + n * DAY_MS).toISOString().slice(0, 10);
}
const minDate = (a: string, b: string): string => (a < b ? a : b);
const maxDate = (a: string, b: string): string => (a > b ? a : b);

const storeKey = (slug: string): string => `gameplan.timeline.collapsed.${slug}`;
function loadCollapsed(slug: string): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(storeKey(slug)) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
function saveCollapsed(slug: string, ids: string[]): void {
  try {
    localStorage.setItem(storeKey(slug), JSON.stringify(ids));
  } catch {
    /* storage unavailable: collapse state lasts for this session only */
  }
}

const atRisk = (t: TreeTask): boolean => t.health === 'late' || t.health === 'conflict';
const FALLBACK = 'var(--gp-accent)';

const plural = (n: number): string => `${n} ${n === 1 ? 'task' : 'tasks'}`;

export function TimelineTab({
  slug,
  zoom = 'week',
  view = DEFAULT_VIEW,
  groupBy = view.groupBy,
  readOnly = false,
  onResetFilters,
  timelineRef,
}: {
  slug: string;
  zoom?: Zoom;
  /** Filters and bar badges (S4); hidden tasks lose their rows and every link touching them. */
  view?: ProjectView;
  /** Overrides `view.groupBy`. */
  groupBy?: GroupBy;
  /** Archived project: no dragging, linking or quick task. */
  readOnly?: boolean;
  /** Clears the task filters (the quiet "Reset filters" when they hide everything). */
  onResetFilters?: () => void;
  /** Exposes the timeline's handle (Today, centre on a task) to the header. */
  timelineRef?: Ref<TimelineHandle | null>;
}) {
  const project = useProject(slug);
  const settings = useSettings();
  const reschedule = useReschedule();
  const addDependency = useAddDependency();
  const { openTask, openNewTask, openNewMilestone, openGroup } = usePaneNav();
  const pane = parsePane(useSearch());
  const selectedId = pane?.kind === 'task' ? pane.taskId : undefined;
  const selectedGroupId = pane?.kind === 'group' && pane.group === groupBy ? pane.id : undefined;
  const tl = useRef<TimelineHandle>(null);
  useImperativeHandle(timelineRef, () => ({ scrollToToday: () => tl.current?.scrollToToday(), centreOn: (id: string) => tl.current?.centreOn(id) }), []);
  const weekStart = settings.data?.week_start === 'sun' ? 'sun' : 'mon';
  const draft = useDraftBar();
  const [stored, setStored] = useState(() => ({ slug, ids: loadCollapsed(slug) }));
  // Collapse state belongs to one project: re-read it when the slug changes.
  if (stored.slug !== slug) setStored({ slug, ids: loadCollapsed(slug) });
  const collapsed = stored.slug === slug ? stored.ids : loadCollapsed(slug);
  const now = todayStr();

  const toggle = useCallback(
    (id: string) => {
      const next = collapsed.includes(id) ? collapsed.filter((x) => x !== id) : [...collapsed, id];
      saveCollapsed(slug, next);
      setStored({ slug, ids: next });
    },
    [slug, collapsed],
  );

  const built = useMemo(() => {
    const tree = project.data;
    if (!tree) return null;
    const taskIds = new Set<string>();
    const shown = (t: TreeTask): boolean => matchesView(t, view);
    const milestoneIds = new Set<string>();

    const milestoneOf = new Map(tree.milestones.map((m) => [m.id, m]));
    const dueOf = (m: (typeof tree.milestones)[number]): string | null => m.due ?? null;

    /** A task bar: its milestone's colour, its area's colour as an end strip, a risk ring when late or past its milestone. */
    const taskRow = (t: TreeTask, group: string, milestoneId: string): TLRow => {
      taskIds.add(t.id);
      const m = milestoneOf.get(milestoneId);
      const s = t.start ?? t.end;
      const e = t.end ?? t.start;
      const due = m ? dueOf(m) : null;
      const pastDue = !!(e && due && e > due);
      const risky = atRisk(t) || pastDue;
      const bars: TLBar[] =
        s && e
          ? [
              {
                id: t.id,
                kind: 'task',
                label: t.title,
                start: s,
                end: e,
                fill: t.area ? areaColour(t.area, tree.project.areas) : (t.milestoneColor ?? m?.color ?? FALLBACK),
                strip: t.milestoneColor ?? m?.color ?? FALLBACK,
                progress: t.progress.pct,
                risk: risky,
                pastMark: pastDue && groupBy === 'milestone' && m ? m.id : undefined,
                draggable: true,
                badges: {
                  priority: view.show.priority ? t.priority.toUpperCase() : undefined,
                  executor: view.show.executor ? t.executor : undefined,
                  important: view.show.important && t.important,
                },
              },
            ]
          : [];
      return { id: t.id, label: t.title, meta: t.end ? fmtDate(t.end, now) : undefined, dot: risky ? 'risk' : undefined, bars, group };
    };

    const groups: TLGroup[] = [];
    const rows: TLRow[] = [];
    const draftGroup = draft?.milestoneId && groupBy === 'milestone' && tree.milestones.some((m) => m.id === draft.milestoneId) ? draft.milestoneId : undefined;

    if (groupBy === 'milestone') {
      for (const m of tree.milestones) {
        const due = m.due ?? m.span.end ?? undefined;
        const late = m.health === 'late' || m.health === 'conflict' || m.tasks.some((t) => !!(m.due && t.end && t.end > m.due));
        const color = m.color ?? FALLBACK;
        const isCollapsed = collapsed.includes(m.id);
        const visible = m.tasks.filter(shown);
        const lineStart = m.start ?? m.span.start;
        const lineEnd = m.due ?? m.span.end;
        const dueText = due ? fmtDate(due, now) : undefined;
        groups.push({
          id: m.id,
          kind: 'milestone',
          label: m.name,
          collapsed: isCollapsed,
          due: isCollapsed ? [plural(visible.length), dueText].filter(Boolean).join(' · ') : dueText,
          swatch: color,
          mark: due ? { id: m.id, date: due, color, risk: late } : undefined,
          line: lineStart && lineEnd ? { start: lineStart, end: lineEnd, pct: m.taskPct ?? 0, color } : undefined,
        });
        milestoneIds.add(m.id);
        for (const t of visible) rows.push(taskRow(t, m.id, m.id));
      }
    } else {
      const all = tree.milestones.flatMap((m) => m.tasks.filter(shown).map((t) => ({ t, mid: m.id })));
      const buckets = [...tree.project.areas.map((a) => ({ id: a.id, label: a.name })), { id: NO_AREA, label: 'No area' }];
      for (const b of buckets) {
        const ts = all.filter(({ t }) => (t.area?.id ?? NO_AREA) === b.id);
        if (!ts.length) continue;
        const area = tree.project.areas.find((a) => a.id === b.id);
        const color = area ? areaColour(area, tree.project.areas) : 'var(--gp-text3)';
        const starts = ts.map(({ t }) => t.start ?? t.end).filter((d): d is string => !!d);
        const ends = ts.map(({ t }) => t.end ?? t.start).filter((d): d is string => !!d);
        const live = ts.filter(({ t }) => t.status !== 'cancelled');
        const done = live.filter(({ t }) => t.status === 'done').length;
        const isCollapsed = collapsed.includes(b.id);
        const last = ends.length ? ends.reduce(maxDate) : undefined;
        groups.push({
          id: b.id,
          kind: 'area',
          label: b.label,
          collapsed: isCollapsed,
          due: isCollapsed && last ? `${plural(ts.length)} · ${fmtDate(last, now)}` : plural(ts.length),
          swatch: color,
          line: starts.length && last ? { start: starts.reduce(minDate), end: last, pct: live.length ? Math.round((done / live.length) * 100) : 0, color } : undefined,
        });
        for (const { t, mid } of ts) rows.push(taskRow(t, b.id, mid));
      }
    }

    if (draft) {
      const g = draftGroup ?? groups[0]?.id;
      const draftColour = (draft.milestoneId ? milestoneOf.get(draft.milestoneId)?.color : undefined) ?? tree.milestones[0]?.color ?? FALLBACK;
      const row: TLRow = {
        id: 'draft',
        label: 'Untitled task',
        bars: [
          {
            id: 'draft',
            kind: 'draft',
            label: 'Untitled task',
            start: draft.start,
            end: draft.end,
            fill: draftColour,
            strip: draftColour,
            progress: 0,
            risk: false,
            draggable: false,
          },
        ],
        group: g,
      };
      // Rows of one group must stay contiguous: insert after the last row of that group.
      let at = -1;
      rows.forEach((r, i) => {
        if (r.group === g) at = i;
      });
      if (at < 0) rows.push(row);
      else rows.splice(at + 1, 0, row);
    }

    const links: TLLink[] = [];
    for (const m of tree.milestones)
      for (const t of m.tasks) {
        // Links touching a task the filters hide are dropped (before the timeline re-routes collapsed groups).
        if (!taskIds.has(t.id)) continue;
        for (const d of t.dependsOn) if (d.kind !== 'task' || taskIds.has(d.id)) links.push({ fromId: d.id, toId: t.id, bad: d.bad });
      }

    const dated = rows.flatMap((r) => r.bars);
    const taskBars = dated.filter((b) => b.kind !== 'milestone');
    const starts = taskBars.map((b) => b.start);
    const ends = taskBars.map((b) => b.end);
    const from = addDays(starts.length ? starts.reduce(minDate) : now, -7);
    const to = maxDate(addDays(ends.length ? ends.reduce(maxDate) : now, 14), addDays(now, 45));
    // Start on a week boundary so the first column is a full, labelled week.
    return { rows, groups, links, from: weekStartOf(minDate(from, addDays(now, -7)), weekStart), to, taskIds, milestoneIds, hasTasks: tree.milestones.some((m) => m.tasks.length > 0) || !!draft, filteredOut: taskIds.size === 0 };
  }, [project.data, groupBy, view, collapsed, draft, now, weekStart]);

  // The group pane asks to centre a task: expand its group if it is collapsed, then centre once it is drawn.
  const [pendingCentre, setPendingCentre] = useState<string | null>(null);
  useEffect(
    () =>
      onCentreRequest((taskId) => {
        const row = built?.rows.find((r) => r.id === taskId);
        if (row?.group && collapsed.includes(row.group)) toggle(row.group);
        setPendingCentre(taskId);
      }),
    [built, collapsed, toggle],
  );
  useEffect(() => {
    if (!pendingCentre) return;
    tl.current?.centreOn(pendingCentre);
    setPendingCentre(null);
  }, [pendingCentre, built]);

  // Arriving with a task open (from Home, the menu bar, a link): bring its bar into view once the timeline is drawn.
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current || !built) return;
    arrived.current = true;
    if (!selectedId) return;
    const row = built.rows.find((r) => r.id === selectedId);
    if (row?.group && collapsed.includes(row.group)) toggle(row.group);
    requestAnimationFrame(() => setPendingCentre(selectedId));
  }, [built, selectedId, collapsed, toggle]);

  if (!built) {
    return <section aria-label="Timeline" className="pj-body tl-host" />;
  }
  return (
    <section aria-label="Timeline" className="pj-body tl-host">
      {built.hasTasks && built.filteredOut && (
        <div className="pj-nomatch">
          <span>No tasks match the filters</span>
          {onResetFilters && <Button variant="quiet" label="Reset filters" onClick={onResetFilters} />}
        </div>
      )}
      <Timeline
        ref={tl}
        key={`${slug}:${groupBy}:${zoom}`}
        variant="project"
        selectedId={selectedId}
        selectedGroupId={selectedGroupId}
        onOpenGroup={(id) => openGroup(slug, groupBy, id)}
        onFocusTask={(id) => {
          if (built.taskIds.has(id)) openTask(slug, id);
        }}
        empty={
          built.hasTasks ? undefined : (
            <TimelineEmpty
              title="No tasks yet"
              hint={readOnly ? undefined : "Add a task, or set a milestone to aim for."}
              choices={
                readOnly
                  ? undefined
                  : [
                      { label: 'New task', visual: 'task', onClick: () => openNewTask(slug) },
                      { label: 'New milestone', visual: 'milestone', onClick: () => openNewMilestone(slug) },
                    ]
              }
            />
          )
        }
        rows={built.rows}
        links={built.links}
        groups={built.groups}
        from={built.from}
        to={built.to}
        today={now}
        zoom={zoom}
        weekStart={weekStart}
        showWeekends={settings.data?.show_weekends ?? true}
        initialScrollToToday
        onToggleGroup={toggle}
        onOpen={(id) => {
          if (built.taskIds.has(id)) openTask(slug, id);
        }}
        onReschedule={
          readOnly
            ? undefined
            : (id, dates) => {
                if (!built.taskIds.has(id)) return;
                return reschedule.mutateAsync({ id, start: dates.start, end: dates.end });
              }
        }
        onLink={
          readOnly
            ? undefined
            : (fromId, toId) => {
                // Dragging A's end onto B makes B depend on A. Milestones cannot depend on anything.
                if (!built.taskIds.has(toId)) return;
                if (built.taskIds.has(fromId)) addDependency.mutate({ fromTaskId: toId, taskId: fromId });
                else if (built.milestoneIds.has(fromId)) addDependency.mutate({ fromTaskId: toId, milestoneId: fromId });
              }
        }
      />
    </section>
  );
}
