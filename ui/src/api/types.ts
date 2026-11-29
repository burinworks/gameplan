import type { home, listProjects, milestoneDetail, overview, taskDetail, timeline } from '../../../src/domain/queries';
import type { publicSettings } from '../../../src/domain/settings';
import type { listTemplates } from '../../../src/domain/templates';

export type { Project, Milestone, Task, Todo, Attachment, EventRow, TaskStatus, Executor, Priority, InboxItem } from '../../../src/domain/types';
export type { ProjectTree, TreeTask, TreeMilestone, TreeTodo, TreeLogEntry, LinkRef, UpdateRow } from '../../../src/domain/queries';
export type { SearchHit } from '../../../src/domain/search';
export type { Health, TodoState } from '../../../src/domain/derive';

export type Home = ReturnType<typeof home>;
export type TimelineRows = ReturnType<typeof timeline>;
export type ProjectListItem = ReturnType<typeof listProjects>[number];
export type TaskDetail = ReturnType<typeof taskDetail>;
export type MilestoneDetail = ReturnType<typeof milestoneDetail>;
/** The engine no longer has a paused state; `paused` stays optional (never sent) until the Projects screen drops it. */
export type Overview = ReturnType<typeof overview> & {
  paused?: { slug: string; name: string; color: string | null; progress: { pct: number }; nextMilestone: { name: string; due: string | null } | null; pausedSince: string | null }[];
};
/** `show_paused` was removed from the engine; kept optional (never sent) until the Settings screen drops it. */
export type PublicSettings = ReturnType<typeof publicSettings> & { show_paused?: boolean };
export type TemplateInfo = ReturnType<typeof listTemplates>[number];

/** One execution-log entry as the HTTP routes return it (newest first in lists). */
export interface LogRow {
  id: string;
  text: string;
  by: string;
  at: string;
  editedAt: string | null;
}
