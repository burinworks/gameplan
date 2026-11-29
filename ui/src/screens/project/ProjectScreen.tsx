import { useRef, useState } from 'react';
import { useLocation, useSearch } from 'wouter';
import { useArchivedView, useProject } from '../../api/hooks';
import { paths, type ProjectTab } from '../../app/routes';
import { usePaneNav } from '../../pane/Pane';
import { useShortcut } from '../../app/shortcuts';
import type { TimelineHandle } from '../../timeline/Timeline';
import { Button, Icon, Menu, Page, Segmented, Select } from '../../ui';
import { ListTab } from './ListTab';
import { TimelineTab, type GroupBy } from './TimelineTab';
import { ArchivedBanner } from './ArchivedBanner';
import { TitleMenu } from './TitleMenu';
import { UpdatesTab, type Actor } from './UpdatesTab';
import './project.css';

const TABS: { value: ProjectTab; label: string }[] = [
  { value: 'timeline', label: 'Timeline' },
  { value: 'list', label: 'List' },
  { value: 'updates', label: 'Updates' },
];

type Zoom = 'day' | 'week' | 'month';
type TimelineZoom = NonNullable<Parameters<typeof TimelineTab>[0]['zoom']>;

/**
 * `readOnly` (an archived project): no `+`, no Today (S14), and the timeline turns off dragging, linking and quick tasks.
 */
export function ProjectScreen({ slug, tab, readOnly: readOnlyProp = false }: { slug: string; tab: ProjectTab; readOnly?: boolean }) {
  const [, navigate] = useLocation();
  const search = useSearch();
  const { openNewTask, openNewMilestone } = usePaneNav();
  const project = useProject(slug);
  // Archived: read-only (no + menu, banner under the header).
  const archived = useArchivedView();
  const readOnly = readOnlyProp || archived;
  const [zoom, setZoom] = useState<Zoom>('week');
  const [groupBy, setGroupBy] = useState<GroupBy>('milestone');
  const [actor, setActor] = useState<Actor>('all');
  const timeline = useRef<TimelineHandle>(null);
  const showToday = tab === 'timeline' && !readOnly;
  const scrollToToday = () => timeline.current?.scrollToToday();
  useShortcut('t', scrollToToday, { when: () => showToday });

  const firstOpen = project.data?.milestones.find((m) => m.status !== 'done');
  const goTab = (t: ProjectTab) => navigate(paths.project(slug, t) + (search ? `?${search}` : ''));
  const newTask = () => openNewTask(slug, { milestoneId: firstOpen?.id });

  const add = (
    <Menu
      align="end"
      label="New"
      triggerClassName="pj-add"
      trigger={<Icon name="plus" size={16} />}
      items={[
        { label: 'New task', onSelect: newTask },
        { label: 'New milestone', onSelect: () => openNewMilestone(slug) },
      ]}
    />
  );

  // Header, right side (S1). Timeline: Filters · Today · Day/Week/Month · +. List: +. Updates: its actor filter.
  // Kept as one block; `+` and Today are left out for a read-only (archived) project.
  const actions =
    tab === 'updates' ? (
      <Segmented
        label="Filter updates"
        options={[
          { value: 'all', label: 'All' },
          { value: 'agents', label: 'Agents' },
          { value: 'you', label: 'You' },
        ]}
        value={actor}
        onChange={setActor}
      />
    ) : (
      <>
        {tab === 'timeline' && (
          <Select
            label="Group by"
            value={groupBy}
            onChange={(v) => setGroupBy(v === 'area' ? 'area' : 'milestone')}
            options={[
              { value: 'milestone', label: 'Milestone' },
              { value: 'area', label: 'Area' },
            ]}
          />
        )}
        {showToday && <Button variant="secondary" icon="calendar" label="Today" onClick={scrollToToday} />}
        {tab === 'timeline' && (
          <Segmented
            label="Zoom"
            options={[
              { value: 'day', label: 'Day' },
              { value: 'week', label: 'Week' },
              { value: 'month', label: 'Month' },
            ]}
            value={zoom}
            onChange={setZoom}
          />
        )}
        {!readOnly && add}
      </>
    );

  return (
    <Page
      className="pj"
      bodyClassName="pj-page"
      label="Project"
      title={<TitleMenu slug={slug} />}
      toolbar={<Segmented label="Project views" options={TABS} value={tab} onChange={goTab} />}
      actions={actions}
    >
      {readOnly && project.data && <ArchivedBanner project={project.data.project} />}
      {tab === 'timeline' && <TimelineTab key={slug} slug={slug} zoom={zoom as TimelineZoom} groupBy={groupBy} readOnly={readOnly} timelineRef={timeline} />}
      {tab === 'list' && <ListTab slug={slug} readOnly={readOnly} />}
      {tab === 'updates' && <UpdatesTab slug={slug} actor={actor} readOnly={readOnly} />}
    </Page>
  );
}
