import type { DatabaseSync } from 'node:sqlite';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { asWeekStart, type Clock } from '../clock.js';
import { planMilestone } from '../domain/plan.js';
import { todoStates } from '../domain/derive.js';
import { home, inbox, listProjects, milestoneDetail, projectTree, taskDetail, updates, type TreeMilestone, type TreeTask } from '../domain/queries.js';
import { rescheduleTask } from '../domain/reschedule.js';
import { search } from '../domain/search.js';
import { searchAll } from '../domain/search-all.js';
import { parseWhen } from '../domain/search-params.js';
import { getSettings } from '../domain/settings.js';
import { isBlockedApp, REFUSALS } from './gate.js';
import { INBOX_MAX } from '../domain/inbox-text.js';
import type { Store } from '../domain/store.js';
import { listTemplates } from '../domain/templates.js';
import { ATTACHMENT_KIND, ATTACHMENT_ROLE, EXECUTOR, GameplanError, MILESTONE_STATUS, PRIORITY, PROJECT_STATUS, TASK_STATUS, type Ctx } from '../domain/types.js';

export interface ToolDeps {
  store: Store;
  db: DatabaseSync;
  clock: Clock;
  actor: () => string;
}

export const INSTRUCTIONS = `Gameplan is the user's plan of record: Projects › Milestones › Tasks › To-dos, with dependencies and deliverables.
Every change you make is logged with your name and shown to the user.
- Every milestone has a start and a later due date, never the same day.
- Before starting a milestone, plan it in one plan_milestone call (tasks, to-dos, dependencies).
- Call complete_todo right after you finish each to-do.
- Finishing a task sends it to the user's review (status review). Never tell the user it is done; say it is waiting for their review.
- attach every commit / PR / ticket you make or use for a task.
- End every work session on a task with set_resume_note: it appends one line to the task's execution log (where you stopped, what comes next).
- When a plan changes, edit to-dos in place (update_todo, remove_todo, reorder_todos) instead of adding duplicates.
- Put loose ideas and side issues in the inbox with capture instead of creating tasks.
- When dates slip, reschedule_task with a reason (cascade: true to push dependents).
- Read cheaply: get_today, get_at_risk, get_project depth=tasks; get_task for one task's details.
- search takes types, status, projects and when to narrow results.
- Never archive unless the user asks.`;

const REVIEW_NOTE = "waiting for the user's review — tell them it is ready to review, not that it is done";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD');
const todoItem = z.object({ title: z.string().min(1), after: z.array(z.number().int()).optional().describe('indices of to-dos in this list that must be done first; default: none — to-dos can be done in any order') });
const link = z.object({ url: z.string().min(1), title: z.string().optional() });
const taskFields = {
  title: z.string().min(1),
  description: z.string().optional().describe('context for whoever does the task'),
  area: z.string().optional().describe("one of the project's area names"),
  start: date.optional(),
  end: date.optional().describe('inclusive; give start and end together, or neither'),
  priority: z.enum(PRIORITY).optional(),
  executor: z.enum(EXECUTOR).optional().describe('who does it: manual (the user), ai, or together'),
  important: z.boolean().optional(),
  labels: z.array(z.string()).optional(),
  todos: z.array(todoItem).optional(),
  links: z.array(link).optional().describe('context: vault notes (projects/…), files, urls'),
};
const entity = z.enum(['project', 'milestone', 'task', 'todo']);

const compactTask = (t: TreeTask, full: boolean) => ({
  id: t.id,
  title: t.title,
  area: t.area?.name ?? null,
  start: t.start,
  end: t.end,
  status: t.status,
  priority: t.priority,
  executor: t.executor,
  ...(t.important ? { important: true } : {}),
  progress: `${t.progress.done}/${t.progress.total}`,
  health: t.health,
  ...(t.reasons.length ? { reasons: t.reasons } : {}),
  ...(t.dependsOn.length ? { depends_on: t.dependsOn.map((d) => ({ id: d.id, title: d.title, ...(d.bad ? { bad: true } : {}) })) } : {}),
  ...(full
    ? {
        todos: t.todos.map((d) => ({ id: d.id, title: d.title, state: d.state })),
        deliverables: t.deliverables.map((a) => ({ id: a.id, kind: a.kind, ref: a.ref, title: a.title, state: a.state })),
      }
    : {}),
});

const compactMilestone = (m: TreeMilestone, depth: 'milestones' | 'tasks' | 'full') => ({
  id: m.id,
  name: m.name,
  start: m.start,
  due: m.due,
  status: m.status,
  tasks_done: `${m.tasksDone}/${m.tasksTotal}`,
  progress: `${m.progress.done}/${m.progress.total} (${m.progress.pct}%)`,
  health: m.health,
  ...(m.missed ? { missed: true } : {}),
  ...(depth === 'milestones' ? { tasks_count: m.tasks.length } : { tasks: m.tasks.map((t) => compactTask(t, depth === 'full')) }),
});

export function registerTools(server: McpServer, deps: ToolDeps): void {
  const { store, db } = deps;
  const ctx = (reason?: string): Ctx => ({ actor: deps.actor(), ...(reason ? { reason } : {}) });
  const today = () => store.today();

  const touch = () => {
    const name = deps.actor().replace(/^ai:/, '');
    const now = deps.clock.now();
    db.prepare(
      'INSERT INTO agent_clients(name, first_seen, last_seen, calls) VALUES (?, ?, ?, 1) ON CONFLICT(name) DO UPDATE SET last_seen = excluded.last_seen, calls = calls + 1',
    ).run(name, now, now);
  };

  const tool = <S extends z.ZodRawShape>(name: string, description: string, shape: S, fn: (args: z.infer<z.ZodObject<S>>) => unknown) => {
    server.registerTool(name, { description, inputSchema: shape }, (async (args: z.infer<z.ZodObject<S>>) => {
      try {
        const client = deps.actor().replace(/^ai:/, '');
        if (isBlockedApp(db, client)) throw new GameplanError('forbidden', REFUSALS.blocked.message);
        touch();
        const out = fn(args);
        return { content: [{ type: 'text' as const, text: JSON.stringify(out ?? { ok: true }) }] };
      } catch (err) {
        const msg = err instanceof GameplanError ? `${err.code}: ${err.message}` : `error: ${(err as Error).message}`;
        return { isError: true, content: [{ type: 'text' as const, text: msg }] };
      }
    }) as never);
  };

  tool('list_projects', 'List projects (default: active) with progress, at-risk count and next milestone.', { status: z.enum([...PROJECT_STATUS, 'all']).optional() }, (a) =>
    listProjects(db, today(), a.status ?? 'active').map((p) => ({
      slug: p.slug,
      name: p.name,
      status: p.status,
      ...(p.demo ? { demo: true } : {}),
      progress: `${p.progress.pct}%`,
      at_risk: p.atRisk,
      next_milestone: p.nextMilestone,
    })),
  );

  tool(
    'get_project',
    'One project: milestones (depth=milestones, default), plus compact tasks (depth=tasks), plus to-dos and deliverables (depth=full). Use get_task for descriptions.',
    { slug: z.string(), depth: z.enum(['milestones', 'tasks', 'full']).optional() },
    (a) => {
      const tree = projectTree(db, a.slug, today());
      const p = tree.project;
      return {
        slug: p.slug,
        name: p.name,
        status: p.status,
        repo: p.repo,
        github: p.github,
        vault_note: p.vaultNote,
        areas: p.areas.map((x) => x.name),
        defaultPriority: p.defaultPriority,
        defaultExecutor: p.defaultExecutor,
        progress: `${p.progress.done}/${p.progress.total} (${p.progress.pct}%)`,
        milestones: tree.milestones.map((m) => compactMilestone(m, a.depth ?? 'milestones')),
      };
    },
  );

  tool('get_milestone', 'One milestone with its goal (description) and compact tasks.', { id: z.string() }, (a) => {
    const m = milestoneDetail(db, a.id, today());
    return { ...compactMilestone(m, 'tasks'), description: m.description, project: m.project.slug };
  });

  tool('get_task', 'One task: description, to-dos with state (next/locked/done/open), context, deliverables, dependencies and its last 10 events.', { id: z.string() }, (a) => {
    const t = taskDetail(db, a.id, today());
    return {
      ...compactTask(t, false),
      description: t.description,
      project: t.project.slug,
      milestone: t.milestone,
      labels: t.labels,
      resume: t.resume,
      todos: t.todos.map((d) => ({ id: d.id, title: d.title, state: d.state })),
      context: t.context.map((x) => ({ id: x.id, kind: x.kind, title: x.title, url: x.url })),
      deliverables: t.deliverables.map((x) => ({ id: x.id, kind: x.kind, ref: x.ref, title: x.title, url: x.url, state: x.state })),
      blocks: t.blocks.map((b) => ({ id: b.id, title: b.title })),
      events: t.events.map((e) => ({ at: e.at, actor: e.actor, kind: e.kind, label: e.label, reason: e.reason })),
    };
  });

  tool(
    'get_today',
    "The user's day: plan (up to 3 tasks they chose, with when), pick_up (tasks with a resume note), also_today (other open tasks dated today), needs_review (finished AI work waiting for them).",
    {},
    () => {
      const h = home(db, today(), getSettings(db));
      return {
        plan: h.plan.map((p) => ({ n: p.n, id: p.task.id, title: p.task.title, project: p.task.project, when: p.when, ...(p.resume ? { resume: p.resume.note } : {}) })),
        pick_up: h.pickUp.map((p) => ({ id: p.task.id, title: p.task.title, project: p.task.project, resume: p.resume.note })),
        also_today: h.alsoToday.map((t) => ({ id: t.id, title: t.title, project: t.project, end: t.end, progress: `${t.progress.done}/${t.progress.total}`, executor: t.executor })),
        needs_review: h.needsReview.map((r) => ({ id: r.task.id, title: r.task.title, project: r.project, by: r.by })),
      };
    },
  );

  tool('get_at_risk', 'Tasks that are late or in conflict (start before a dependency ends, end after milestone due), with reasons.', {}, () =>
    home(db, today(), getSettings(db)).atRisk.map((t) => ({ id: t.id, title: t.title, project: t.project, health: t.health, reasons: t.reasons })),
  );

  tool(
    'get_updates',
    'Recent changes (newest first): who changed what, when and why.',
    { since: z.string().optional().describe('ISO date or datetime'), project: z.string().optional(), limit: z.number().int().min(1).max(200).optional() },
    (a) =>
      updates(db, { since: a.since, project: a.project, limit: a.limit ?? 50, tz: getSettings(db).time_zone }).map((e) => ({
        at: e.at,
        actor: e.actor,
        kind: e.kind,
        entity: e.entity,
        id: e.entityId,
        label: e.label,
        project: e.project?.slug ?? null,
        ...(e.before ? { before: e.before } : {}),
        ...(e.after ? { after: e.after } : {}),
        ...(e.reason ? { reason: e.reason } : {}),
      })),
  );

  tool(
    'search',
    'Search projects, milestones, tasks, to-dos, attachments and inbox items by text. Narrow it with types, projects, status, priority, done_by and when; any filter returns { total, hits }.',
    {
      q: z.string().min(1),
      types: z.array(z.enum(['task', 'milestone', 'todo', 'project', 'attachment', 'inbox'])).optional(),
      projects: z.array(z.string()).optional().describe('project slugs'),
      status: z.array(z.enum(['open', 'review', 'done'])).optional(),
      priority: z.array(z.enum(PRIORITY)).optional(),
      done_by: z.array(z.enum(EXECUTOR)).optional(),
      when: z.string().optional().describe('overdue, week, 2weeks or YYYY-MM-DD..YYYY-MM-DD'),
      include_archived: z.boolean().optional(),
      sort: z.enum(['relevance', 'due', 'start', 'updated', 'priority', 'name']).optional(),
      limit: z.number().int().min(1).max(200).optional().describe('default 20'),
    },
    (a) => {
      const filtered = a.types || a.projects || a.status || a.priority || a.done_by || a.when || a.include_archived !== undefined || a.sort || a.limit;
      if (!filtered) return search(db, a.q).map((h) => ({ type: h.type, id: h.id, title: h.title, project: h.project, path: h.path }));
      const r = searchAll(
        db,
        {
          q: a.q,
          types: a.types,
          projects: a.projects,
          status: a.status,
          priority: a.priority,
          doneBy: a.done_by,
          when: a.when ? parseWhen(a.when) : undefined,
          includeArchived: a.include_archived,
          sort: a.sort,
          limit: a.limit ?? 20,
        },
        today(),
        asWeekStart(getSettings(db).week_start),
      );
      return {
        total: r.total,
        hits: r.hits.map((h) => ({
          type: h.type,
          id: h.id,
          title: h.title,
          path: h.path,
          ...(h.taskId ? { task_id: h.taskId } : {}),
          ...(h.status ? { status: h.status } : {}),
          ...(h.end ? { end: h.end } : {}),
          ...(h.due ? { due: h.due } : {}),
        })),
      };
    },
  );

  tool(
    'create_project',
    'Create a project with optional areas and a first milestone, or from a template (see list_templates) with a start date.',
    {
      name: z.string().min(1),
      color: z.string().optional(),
      areas: z.array(z.union([z.string(), z.object({ name: z.string(), color: z.string().optional() })])).optional(),
      first_milestone: z.object({ name: z.string(), start: date, due: date.describe('after start') }).optional(),
      repo: z.string().optional(),
      github: z.string().optional().describe('owner/name'),
      vault_note: z.string().optional(),
      template: z.enum(['report', 'launch', 'research']).optional().describe('built-in template: milestones, dated tasks and to-dos'),
      start_date: date.optional().describe('template start date (default today)'),
    },
    (a) => {
      const p = store.createProject(ctx(), {
        name: a.name,
        color: a.color,
        areas: a.areas?.map((x) => (typeof x === 'string' ? { name: x } : x)),
        firstMilestone: a.first_milestone,
        repo: a.repo,
        github: a.github,
        vaultNote: a.vault_note,
        template: a.template,
        startDate: a.start_date,
      });
      const milestones = (db.prepare('SELECT count(*) AS n FROM milestones WHERE project_id = ? AND archived_at IS NULL').get(p.id) as { n: number }).n;
      return { id: p.id, slug: p.slug, name: p.name, areas: p.areas.map((x) => x.name), milestones: Number(milestones) };
    },
  );

  tool(
    'configure_project',
    'Change project settings. `areas` is the full ordered list ({id?, name}); omitted areas are deleted if unused.',
    {
      slug: z.string(),
      name: z.string().optional(),
      color: z.string().optional(),
      status: z.enum(PROJECT_STATUS).optional(),
      repo: z.string().optional(),
      github: z.string().optional(),
      vault_note: z.string().optional(),
      default_priority: z.enum(PRIORITY).optional(),
      default_executor: z.enum(EXECUTOR).optional(),
      areas: z.array(z.object({ id: z.string().optional(), name: z.string(), color: z.string().optional() })).optional(),
      labels: z.array(z.string()).optional(),
    },
    (a) => {
      const p = store.configureProject(ctx(), a.slug, {
        name: a.name,
        color: a.color,
        status: a.status,
        repo: a.repo,
        github: a.github,
        vaultNote: a.vault_note,
        defaultPriority: a.default_priority,
        defaultExecutor: a.default_executor,
        areas: a.areas,
        labels: a.labels,
      });
      return { slug: p.slug, name: p.name, status: p.status, defaultPriority: p.defaultPriority, defaultExecutor: p.defaultExecutor, areas: p.areas.map((x) => ({ id: x.id, name: x.name })) };
    },
  );

  tool(
    'create_milestone',
    'Add a milestone to a project. It needs a start and a later due date; estimate them when the user gave none.',
    { project: z.string().describe('project slug'), name: z.string().min(1), start: date.describe('first day; tasks created without dates start here (never before today)'), due: date.describe('after start'), status: z.enum(MILESTONE_STATUS).optional(), description: z.string().optional().describe('the goal') },
    (a) => {
      const m = store.createMilestone(ctx(), a.project, { name: a.name, start: a.start, due: a.due, status: a.status, description: a.description });
      return { id: m.id, name: m.name, start: m.start, due: m.due, status: m.status };
    },
  );

  tool(
    'update_milestone',
    'Rename a milestone or change its start, due date, status or goal.',
    { id: z.string(), name: z.string().optional(), start: date.optional(), due: date.optional().describe('after start'), status: z.enum(MILESTONE_STATUS).optional(), description: z.string().optional() },
    (a) => {
      const m = store.updateMilestone(ctx(), a.id, { name: a.name, start: a.start, due: a.due, status: a.status, description: a.description });
      return { id: m.id, name: m.name, start: m.start, due: m.due, status: m.status };
    },
  );

  tool(
    'plan_milestone',
    'Plan a whole milestone in one call before work starts: tasks with to-dos, context links and dependencies (depends_on = keys in this plan or existing task ids). All or nothing.',
    {
      milestone_id: z.string(),
      start: date.optional().describe("the milestone's start, before its due date; tasks without dates start there (never before today)"),
      tasks: z.array(z.object({ key: z.string().min(1).describe('your handle for depends_on'), ...taskFields, depends_on: z.array(z.string()).optional() })).min(1),
      milestone_depends_on: z.array(z.string()).optional().describe('milestone or task ids this whole milestone waits for'),
    },
    (a) =>
      planMilestone(store, ctx(), a.milestone_id, {
        tasks: a.tasks.map(({ depends_on, ...t }) => ({ ...t, dependsOn: depends_on })),
        milestoneDependsOn: a.milestone_depends_on,
        milestoneStart: a.start,
      }),
  );

  tool(
    'create_task',
    'Create one task in a milestone, optionally with to-dos, prerequisites (after = task ids) and context links.',
    { milestone_id: z.string(), ...taskFields, after: z.array(z.string()).optional().describe('ids of tasks that must finish first') },
    (a) => {
      const { milestone_id, ...input } = a;
      const t = store.createTask(ctx(), milestone_id, input);
      return { id: t.id, title: t.title, start: t.start, end: t.end, status: t.status };
    },
  );

  tool(
    'update_task',
    'Change a task: title, description, area, status, priority, executor, importance, labels, milestone. To change dates use reschedule_task.',
    {
      id: z.string(),
      title: z.string().optional(),
      description: z.string().optional(),
      area: z.string().nullable().optional(),
      status: z.enum(TASK_STATUS).optional(),
      priority: z.enum(PRIORITY).optional(),
      executor: z.enum(EXECUTOR).optional(),
      important: z.boolean().optional(),
      labels: z.array(z.string()).optional(),
      milestone_id: z.string().optional(),
      start: date.optional().describe('not allowed here — use reschedule_task'),
      end: date.optional().describe('not allowed here — use reschedule_task'),
    },
    (a) => {
      const { id, milestone_id, ...rest } = a;
      const t = store.updateTask(ctx(), id, { ...rest, milestoneId: milestone_id });
      return { id: t.id, title: t.title, status: t.status, priority: t.priority, start: t.start, end: t.end, ...(t.status === 'review' ? { note: REVIEW_NOTE } : {}) };
    },
  );

  tool(
    'reschedule_task',
    'Move a task to new dates with a reason (shown to the user). cascade: true shifts open dependents by the same number of days when the end moves later.',
    { id: z.string(), start: date, end: date, reason: z.string().optional().describe('why the dates changed — required by default'), cascade: z.boolean().optional() },
    (a) => rescheduleTask(store, ctx(a.reason), a.id, { start: a.start, end: a.end, reason: a.reason, cascade: a.cascade }),
  );

  tool('add_todos', 'Append to-dos to a task. To-dos are free-order: one waits for another only when you give it after.', { task_id: z.string(), todos: z.array(todoItem).min(1) }, (a) =>
    store.addTodos(ctx(), a.task_id, a.todos).map((t) => ({ id: t.id, title: t.title })),
  );

  tool('complete_todo', 'Tick a to-do (done: false unticks). Call as soon as you finish a to-do.', { id: z.string(), done: z.boolean().optional() }, (a) => {
    const t = store.setTodoDone(ctx(), a.id, a.done ?? true);
    const task = store.task(t.taskId);
    return { id: t.id, done: t.done, task: { id: task.id, status: task.status }, ...(task.status === 'review' ? { note: REVIEW_NOTE } : {}) };
  });

  tool(
    'update_todo',
    'Edit a to-do in place: rename it, change what it waits for (after = to-do ids in the same task) or tick/untick it (done). Prefer this to adding a duplicate when a plan changes.',
    { id: z.string(), title: z.string().min(1).optional(), after: z.array(z.string()).optional().describe('ids of to-dos in the same task that must be done first'), done: z.boolean().optional() },
    (a) =>
      store.tx(() => {
        let td = store.updateTodo(ctx(), a.id, { title: a.title, after: a.after });
        if (a.done !== undefined) td = store.setTodoDone(ctx(), a.id, a.done);
        const state = todoStates(store.todosOf(td.taskId))[td.id] ?? 'open';
        return { id: td.id, title: td.title, state };
      }),
  );

  tool('remove_todo', 'Remove a to-do (soft delete, undoable by the user). Other to-dos stop waiting for it.', { id: z.string(), reason: z.string().optional() }, (a) => {
    store.removeTodo(ctx(a.reason), a.id);
    return { ok: true };
  });

  tool(
    'reorder_todos',
    "Set the order of a task's to-dos: ids must list every live to-do of the task in the new order.",
    { task_id: z.string(), ids: z.array(z.string()).min(1) },
    (a) => {
      store.guardTask(a.task_id);
      store.task(a.task_id);
      const live = store.todosOf(a.task_id).map((t) => t.id);
      const missing = live.filter((x) => !a.ids.includes(x));
      const extra = a.ids.filter((x) => !live.includes(x));
      if (missing.length || extra.length || new Set(a.ids).size !== a.ids.length)
        throw new GameplanError('invalid', `ids must be exactly the task's ${live.length} live to-dos${missing.length ? ` (missing: ${missing.join(', ')})` : ''}${extra.length ? ` (not in this task: ${extra.join(', ')})` : ''}`);
      store.reorder(ctx(), 'todo', a.ids);
      return { ok: true };
    },
  );

  tool(
    'set_resume_note',
    "Call at the end of every work session on a task: appends one line to the task's execution log, saying where you stopped and what comes next. An empty note is ignored. The newest entry shows under Pick up where you left off.",
    { task_id: z.string(), note: z.string().max(200) },
    (a) => {
      const t = store.setResumeNote(ctx(), a.task_id, a.note);
      return { id: t.id, resume: t.resumeNote };
    },
  );

  tool(
    'plan_day',
    "Set the user's plan for a day: up to 3 open tasks in order, each with an optional when (\"after standup\"). Replaces that day's plan. Only when the user asks.",
    { date: date.optional().describe('default today'), items: z.array(z.object({ task_id: z.string(), when: z.string().max(40).optional() })).max(3) },
    (a) => {
      const d = a.date ?? today();
      return { date: d, items: store.planDay(ctx(), d, a.items.map((x) => ({ taskId: x.task_id, when: x.when }))).map((x) => ({ task_id: x.taskId, when: x.when })) };
    },
  );

  tool('capture', 'Put anything loose here instead of creating tasks. One line or many; the user triages it later.', { text: z.string().min(1).max(INBOX_MAX) }, (a) => {
    const i = store.capture(ctx(), a.text);
    return { id: i.id };
  });

  tool('get_inbox', 'Untriaged inbox items, newest first.', {}, () => inbox(db));

  tool(
    'triage',
    'Handle an inbox item: as task (needs milestone_id; title defaults to the item text), as todo (needs task_id), or dismiss. A multiline item needs title when as: task; as: todo makes one to-do per line (max 20).',
    {
      item_id: z.string(),
      as: z.enum(['task', 'todo', 'dismiss']),
      milestone_id: z.string().optional(),
      task_id: z.string().optional(),
      title: z.string().optional().describe('task title (default: the item text)'),
      area: z.string().optional(),
      start: date.optional(),
      end: date.optional(),
      priority: z.enum(PRIORITY).optional(),
    },
    (a) => {
      let to: Parameters<Store['triageInbox']>[2];
      if (a.as === 'task') {
        if (!a.milestone_id) throw new GameplanError('invalid', 'as: task needs milestone_id');
        const task = Object.fromEntries(Object.entries({ title: a.title, area: a.area, start: a.start, end: a.end, priority: a.priority }).filter(([, v]) => v !== undefined));
        to = { as: 'task', milestoneId: a.milestone_id, task };
      } else if (a.as === 'todo') {
        if (!a.task_id) throw new GameplanError('invalid', 'as: todo needs task_id');
        to = { as: 'todo', taskId: a.task_id };
      } else to = { as: 'dismiss' };
      const r = store.triageInbox(ctx(), a.item_id, to);
      return { item_id: r.item.id, ...(r.created ? { created: r.created } : {}) };
    },
  );

  tool('list_templates', 'Built-in project templates for create_project (template + start_date).', {}, () => listTemplates());

  tool(
    'add_dependency',
    'Make a task wait for another task or a whole milestone (finish-to-start). Cycles are rejected.',
    { from_task_id: z.string().describe('the task that waits'), task_id: z.string().optional(), milestone_id: z.string().optional() },
    (a) => {
      const target = a.task_id ? { taskId: a.task_id } : a.milestone_id ? { milestoneId: a.milestone_id } : null;
      if (!target) throw new GameplanError('invalid', 'give task_id or milestone_id');
      const d = store.addDependency(ctx(), a.from_task_id, target);
      return { id: d.id };
    },
  );

  tool('remove_dependency', 'Remove a dependency by id.', { id: z.string() }, (a) => store.removeDependency(ctx(), a.id));

  tool(
    'attach',
    'Attach a url/path to a task. Attach every commit/PR you make for a task as a deliverable (GitHub urls are parsed). Same url again updates it (e.g. state: merged).',
    { task_id: z.string(), role: z.enum(ATTACHMENT_ROLE), url: z.string().min(1), title: z.string().optional(), state: z.string().optional(), kind: z.enum(ATTACHMENT_KIND).optional() },
    (a) => {
      const x = store.attach(ctx(), a.task_id, { role: a.role, url: a.url, title: a.title, state: a.state, kind: a.kind });
      return { id: x.id, kind: x.kind, ref: x.ref, title: x.title, state: x.state };
    },
  );

  tool('detach', 'Remove an attachment by id.', { id: z.string() }, (a) => store.detach(ctx(), a.id));

  tool('archive', 'Archive (soft-delete) a project, milestone, task or to-do. Only when the user asks; may be disabled by the user.', { entity, id: z.string() }, (a) =>
    store.archive(ctx(), a.entity, a.id),
  );

  tool('restore', 'Restore an archived project, milestone, task or to-do (and what was archived with it).', { entity, id: z.string() }, (a) => store.restore(ctx(), a.entity, a.id));
}
