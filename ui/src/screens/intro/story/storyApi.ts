import { addDays } from '../../../../../src/clock';
import { milestoneHealth, milestoneSpan, rollup, taskHealth, taskProgress } from '../../../../../src/domain/derive';
import { inboxLines, inboxTitle } from '../../../../../src/domain/inbox-text';
import { listTemplates } from '../../../../../src/domain/templates';
import { ApiError, type Method, type Transport } from '../../../api/client';
import type { Home, InboxItem, Milestone, MilestoneDetail, Project, ProjectListItem, ProjectTree, Task, TaskDetail, TimelineRows, TreeMilestone, TreeTask } from '../../../api/types';
import { today as localToday } from '../../../app/today';

export type StoryStage = 'empty' | 'project' | 'milestone' | 'tasks' | 'captured';
export type StoryMode = 'story' | 'live';

export const STORY_PROJECT = { name: 'Launch a podcast', slug: 'launch-a-podcast', color: '#8E4EC6' };
export const STORY_MILESTONE = { name: 'Record the pilot', dueIn: 10, color: '#A780E6' };
export const STORY_TASKS: { title: string; from: number; to: number }[] = [
  { title: 'Book a guest', from: 0, to: 4 },
  { title: 'Set up the recording room', from: 1, to: 5 },
  { title: 'Record the pilot', from: 6, to: 8 },
  { title: 'Edit and publish', from: 9, to: 10 },
];
export const STORY_CAPTURE = 'Ask Dana about intro music';

export interface Story {
  transport: Transport;
  mode: StoryMode;
  today: string;
  reset(stage: StoryStage): void;
  onChange(fn: () => void): () => void;
}

interface StoryProject {
  project: Project;
  milestones: (Milestone & { tasks: Task[] })[];
}

const PASS = ['/api/settings', '/api/badge', '/api/mcp', '/api/agents', '/api/onboarding', '/api/demo', '/api/info', '/api/updates'];
const MILESTONE_COLOURS = [STORY_MILESTONE.color, '#449DF0', '#DD7B2B', '#3FA796'];

const slugify = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'project';

const notFound = (what: string): ApiError => new ApiError('not_found', `${what} not found`, 404);

export function createStory(now: () => Date = () => new Date()): Story {
  let seq = 0;
  let projects: StoryProject[] = [];
  let inbox: InboxItem[] = [];
  const subs = new Set<() => void>();
  const id = (prefix: string): string => `${prefix}_story${(++seq).toString(36)}`;
  const stamp = (): string => now().toISOString();
  const changed = (): void => subs.forEach((f) => f());

  function addProject(name: string, color?: string | null): Project {
    const base = slugify(name);
    let slug = base;
    for (let i = 2; projects.some((p) => p.project.slug === slug); i++) slug = `${base}-${i}`;
    const project: Project = {
      id: id('prj'),
      slug,
      name,
      color: color ?? STORY_PROJECT.color,
      status: 'active',
      statusChangedAt: null,
      vaultNote: null,
      repo: null,
      github: null,
      defaultPriority: 'p2',
      defaultExecutor: 'manual',
      labels: [],
      ord: projects.length,
      archivedAt: null,
      createdAt: stamp(),
      demo: false,
      areas: [],
    };
    projects.push({ project, milestones: [] });
    return project;
  }

  function addMilestone(p: StoryProject, body: { name: string; start?: string | null; due?: string | null; status?: Milestone['status']; description?: string | null; color?: string }): Milestone {
    const m: Milestone & { tasks: Task[] } = {
      id: id('ms'),
      projectId: p.project.id,
      name: body.name,
      start: body.start ?? null,
      due: body.due ?? null,
      status: body.status ?? 'planned',
      description: body.description ?? null,
      color: body.color ?? MILESTONE_COLOURS[p.milestones.length % MILESTONE_COLOURS.length]!,
      ord: p.milestones.length,
      archivedAt: null,
      createdAt: stamp(),
      tasks: [],
    };
    p.milestones.push(m);
    const { tasks: _tasks, ...plain } = m;
    return plain;
  }

  function addTask(m: Milestone & { tasks: Task[] }, body: Partial<Task> & { title: string }): Task {
    const at = stamp();
    const t: Task = {
      id: id('tk'),
      milestoneId: m.id,
      areaId: null,
      title: body.title,
      description: body.description ?? null,
      start: body.start ?? null,
      end: body.end ?? null,
      status: body.status ?? 'todo',
      priority: body.priority ?? 'p2',
      executor: body.executor ?? 'manual',
      important: body.important ?? false,
      labels: [],
      ord: m.tasks.length,
      archivedAt: null,
      createdAt: at,
      updatedAt: at,
      resumeNote: null,
      resumeAt: null,
      resumeBy: null,
    };
    m.tasks.push(t);
    return t;
  }

  function tree(p: StoryProject, today: string): ProjectTree {
    const milestones: TreeMilestone[] = p.milestones.map((m) => {
      const tasks: TreeTask[] = m.tasks.map((t) => {
        const h = taskHealth(t, [], m, today);
        return {
          ...t,
          area: null,
          progress: taskProgress(t.status, []),
          health: h.health,
          reasons: h.reasons,
          ...(h.daysLate !== undefined ? { daysLate: h.daysLate } : {}),
          dependsOn: [],
          blocks: [],
          todos: [],
          context: [],
          deliverables: [],
          deliverableCount: 0,
          milestoneColor: m.color,
          log: [],
          resume: null,
        };
      });
      const counted = tasks.filter((t) => t.status !== 'cancelled');
      const tasksDone = counted.filter((t) => t.status === 'done').length;
      const span = milestoneSpan(tasks, m.due);
      if (m.start && (span.end === null || m.start <= span.end)) span.start = m.start;
      const { tasks: _raw, ...plain } = m;
      return {
        ...plain,
        progress: rollup(tasks.map((t) => ({ status: t.status, todos: [] }))),
        span,
        tasksDone,
        tasksTotal: counted.length,
        taskPct: counted.length ? Math.round((tasksDone / counted.length) * 100) : 0,
        ...milestoneHealth(
          tasks.map((t) => t.health),
          m.due,
          m.status,
          today,
        ),
        blocks: [],
        tasks,
      };
    });
    const all = milestones.flatMap((m) => m.tasks);
    return {
      project: { ...p.project, areas: [], progress: rollup(all.map((t) => ({ status: t.status, todos: [] }))) },
      milestones,
    };
  }

  const trees = (today: string): ProjectTree[] => projects.map((p) => tree(p, today));

  function listItem(t: ProjectTree): ProjectListItem {
    const open = t.milestones.filter((m) => m.status !== 'done').sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.ord - b.ord)[0];
    return {
      id: t.project.id,
      slug: t.project.slug,
      name: t.project.name,
      color: t.project.color,
      status: t.project.status,
      demo: false,
      progress: t.project.progress,
      atRisk: t.milestones.reduce((n, m) => n + m.tasks.filter((x) => x.health === 'late' || x.health === 'conflict').length, 0),
      milestones: t.milestones.map((m) => ({ id: m.id, name: m.name, due: m.due, status: m.status, color: m.color, missed: m.missed })),
      nextMilestone: open ? { id: open.id, name: open.name, due: open.due } : null,
    };
  }

  function home(today: string): Home {
    const todayTasks: Home['todayTasks'] = [];
    for (const t of trees(today))
      for (const m of t.milestones)
        for (const x of m.tasks)
          if ((x.status === 'todo' || x.status === 'doing') && x.start && x.end && x.start <= today && today <= x.end)
            todayTasks.push({
              id: x.id, title: x.title, project: t.project.slug, projectName: t.project.name, color: t.project.color, milestoneColor: x.milestoneColor,
              start: x.start, end: x.end, progress: x.progress, executor: x.executor, status: x.status,
            });
    return { today, todayTasks, atRisk: [], rescheduled: [], plan: [], pickUp: [], alsoToday: todayTasks, needsReview: [], doneThisWeek: { count: 0, items: [] } };
  }

  function timeline(today: string, from: string, to: string): TimelineRows {
    return trees(today).map((t) => ({
      project: { slug: t.project.slug, name: t.project.name },
      color: t.project.color,
      milestones: t.milestones
        .filter((m) => m.span.start !== null && m.span.end !== null && m.span.end >= from && m.span.start <= to)
        .map((m) => ({
          id: m.id,
          name: m.name,
          color: m.color,
          start: m.span.start! < from ? from : m.span.start!,
          end: m.span.end! > to ? to : m.span.end!,
          milestoneStart: m.start,
          taskPct: m.taskPct,
          due: m.due,
          status: m.status,
          progress: m.progress,
          atRisk: m.atRisk,
          missed: m.missed,
        })),
    }));
  }

  function findMilestone(msId: string): { p: StoryProject; m: Milestone & { tasks: Task[] } } {
    for (const p of projects) {
      const m = p.milestones.find((x) => x.id === msId);
      if (m) return { p, m };
    }
    throw notFound(`milestone ${msId}`);
  }

  function milestoneDetail(msId: string, today: string): MilestoneDetail {
    const { p } = findMilestone(msId);
    const t = tree(p, today);
    return { ...t.milestones.find((m) => m.id === msId)!, project: { slug: t.project.slug, name: t.project.name, color: t.project.color } };
  }

  function taskDetail(taskId: string, today: string): TaskDetail {
    for (const t of trees(today))
      for (const m of t.milestones) {
        const x = m.tasks.find((k) => k.id === taskId);
        if (x) return { ...x, project: { slug: t.project.slug, name: t.project.name, color: t.project.color }, milestone: { id: m.id, name: m.name, due: m.due }, events: [] };
      }
    throw notFound(`task ${taskId}`);
  }

  function get(path: string, query: URLSearchParams, today: string): unknown {
    const seg = path.split('/').filter(Boolean).slice(1).map(decodeURIComponent);
    const [a, b] = seg;
    if (a === 'projects' && !b) return trees(today).map(listItem);
    if (a === 'projects' && b) {
      const p = projects.find((x) => x.project.slug === b);
      if (!p) throw notFound(`project "${b}"`);
      return tree(p, today);
    }
    if (a === 'home') return home(today);
    if (a === 'inbox') {
      const items = [...inbox].reverse().map((i) => ({ id: i.id, text: i.text, by: i.actor, at: i.createdAt, title: inboxTitle(i.text), lines: inboxLines(i.text).length, demo: false }));
      return { count: items.length, items };
    }
    if (a === 'timeline') return timeline(today, query.get('from') ?? addDays(today, -10), query.get('to') ?? addDays(today, 45));
    if (a === 'templates') return listTemplates();
    if (a === 'overview') return { archived: [], count: 0 };
    if (a === 'milestones' && b) return milestoneDetail(b, today);
    if (a === 'tasks' && b && seg[2] === 'log') return [];
    if (a === 'tasks' && b) return taskDetail(b, today);
    if (a === 'day-plan') return [];
    if (a === 'search' && b === 'results') return { hits: [], total: 0, counts: { task: 0, milestone: 0, todo: 0, project: 0, attachment: 0, inbox: 0, all: 0 }, archivedCount: 0 };
    if (a === 'search') return [];
    throw notFound(path);
  }

  function post(path: string, body: Record<string, unknown>): unknown {
    const today = localToday(now());
    const seg = path.split('/').filter(Boolean).slice(1).map(decodeURIComponent);
    const [a, b, c] = seg;
    if (a === 'projects' && !b) return addProject(String(body.name ?? '').trim() || 'Project', body.color as string | undefined);
    if (a === 'projects' && b && c === 'milestones') {
      const p = projects.find((x) => x.project.slug === b);
      if (!p) throw notFound(`project "${b}"`);
      const name = String(body.name ?? '').trim() || 'Milestone';
      const told = name === STORY_MILESTONE.name ? { start: today, due: addDays(today, STORY_MILESTONE.dueIn), status: 'active' as const } : {};
      return addMilestone(p, { ...(body as { name: string }), name, ...told });
    }
    if (a === 'milestones' && b && c === 'tasks') {
      const title = String(body.title ?? '').trim() || 'Task';
      const told = STORY_TASKS.find((t) => t.title === title);
      return addTask(findMilestone(b).m, { ...(body as Partial<Task>), title, ...(told ? { start: addDays(today, told.from), end: addDays(today, told.to) } : {}) });
    }
    if (a === 'inbox' && !b) {
      const item: InboxItem = { id: id('inb'), text: String(body.text ?? ''), actor: 'you', createdAt: stamp(), triagedAt: null, triagedTo: null, archivedAt: null, demo: false };
      inbox.push(item);
      return item;
    }
    throw notFound(path);
  }

  const story: Story = {
    mode: 'story',
    get today() {
      return localToday(now());
    },
    reset(stage) {
      seq = 0;
      projects = [];
      inbox = [];
      const today = localToday(now());
      if (stage !== 'empty') {
        addProject(STORY_PROJECT.name, STORY_PROJECT.color);
        const p = projects[0]!;
        if (stage !== 'project') {
          addMilestone(p, { name: STORY_MILESTONE.name, start: today, due: addDays(today, STORY_MILESTONE.dueIn), status: 'active', color: STORY_MILESTONE.color });
          if (stage === 'tasks' || stage === 'captured') for (const t of STORY_TASKS) addTask(p.milestones[0]!, { title: t.title, start: addDays(today, t.from), end: addDays(today, t.to) });
        }
        if (stage === 'captured') post('/api/inbox', { text: STORY_CAPTURE });
      }
      changed();
    },
    onChange(fn) {
      subs.add(fn);
      return () => void subs.delete(fn);
    },
    transport(method: Method, path: string, body?: unknown) {
      if (story.mode === 'live') return undefined;
      const url = new URL(path, 'http://story.local');
      if (!url.pathname.startsWith('/api/') || PASS.some((p) => url.pathname === p || url.pathname.startsWith(`${p}/`))) return undefined;
      const today = localToday(now());
      try {
        if (method === 'GET') return Promise.resolve(get(url.pathname, url.searchParams, today));
        if (method === 'POST') {
          const out = post(url.pathname, (body ?? {}) as Record<string, unknown>);
          changed();
          return Promise.resolve(out);
        }
        return Promise.reject(notFound(url.pathname));
      } catch (e) {
        return Promise.reject(e instanceof ApiError ? e : new ApiError('internal', (e as Error).message, 500));
      }
    },
  };
  return story;
}
