import { keepPreviousData, QueryClient, useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { searchQuery, type SearchUrlState } from '../app/routes';
import { createContext, useContext } from 'react';
import { errorLine } from '../lib/format';
import { clearErrorToasts, toast, useLatestError } from '../ui/toast';
import { api, ApiError } from './client';
import type {
  ArchivedMilestone,
  Attachment,
  Executor,
  Home,
  InboxItem,
  LogRow,
  Milestone,
  MilestoneDetail,
  Overview,
  Priority,
  Project,
  ProjectListItem,
  ProjectTree,
  PublicSettings,
  SearchHit,
  SearchResult,
  SearchType,
  Task,
  TaskDetail,
  TaskStatus,
  TemplateInfo,
  TimelineRows,
  Todo,
  UpdateRow,
} from './types';

export function setErrorLine(message: string | null): void {
  if (message) toast({ kind: 'error', message });
  else clearErrorToasts();
}
export const useErrorLine = (): string | null => useLatestError();
const onError = (e: Error) => setErrorLine(errorLine(e instanceof ApiError ? e : { code: 'internal', message: e.message }));
const mut = { onError, onSuccess: () => setErrorLine(null) };
export interface InlineErrorOpt {
  inlineError?: boolean;
}
const mutFor = (o?: InlineErrorOpt) => (o?.inlineError ? { onSuccess: mut.onSuccess } : mut);

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: true,
        retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 1,
      },
    },
  });
}

export const useHome = () =>
  useQuery({
    queryKey: ['home'],
    queryFn: () => api<Home>('GET', '/api/home'),
    refetchInterval: (q) => (q.state.error instanceof ApiError && q.state.error.code === 'network' ? 3000 : false),
  });

export const useTimeline = (from?: string, to?: string) =>
  useQuery({
    queryKey: ['timeline', from, to],
    queryFn: () => {
      const q = new URLSearchParams();
      if (from) q.set('from', from);
      if (to) q.set('to', to);
      const qs = q.toString();
      return api<TimelineRows>('GET', `/api/timeline${qs ? `?${qs}` : ''}`);
    },
  });

export type ProjectStatusFilter = 'active' | 'done' | 'dropped' | 'all';
export const useProjects = (status: ProjectStatusFilter = 'active') =>
  useQuery({ queryKey: ['projects', status], queryFn: () => api<ProjectListItem[]>('GET', `/api/projects?status=${status}`) });

export const ArchivedView = createContext(false);
export const useArchivedView = (): boolean => useContext(ArchivedView);

export const useProject = (slug: string | undefined, opts: { archived?: boolean } = {}) => {
  const inArchived = useContext(ArchivedView);
  const archived = opts.archived ?? inArchived;
  return useQuery({
    queryKey: archived ? ['project', slug, 'archived'] : ['project', slug],
    queryFn: () => api<ProjectTree>('GET', `/api/projects/${encodeURIComponent(slug!)}${archived ? '?archived=1' : ''}`),
    enabled: !!slug,
  });
};

export const useArchivedMilestones = (slug: string) =>
  useQuery({
    queryKey: ['project', slug, 'archived-milestones'],
    queryFn: () => api<ArchivedMilestone[]>('GET', `/api/projects/${encodeURIComponent(slug)}/archived-milestones`),
  });

export const useTask = (id: string | undefined, opts: { archived?: boolean } = {}) => {
  const inArchived = useContext(ArchivedView);
  const archived = opts.archived ?? inArchived;
  return useQuery({
    queryKey: archived ? ['task', id, 'archived'] : ['task', id],
    queryFn: () => api<TaskDetail>('GET', `/api/tasks/${encodeURIComponent(id!)}${archived ? '?archived=1' : ''}`),
    enabled: !!id,
  });
};

export const useTaskLog = (id: string | undefined) =>
  useQuery({ queryKey: ['task', id, 'log'], queryFn: () => api<LogRow[]>('GET', `/api/tasks/${encodeURIComponent(id!)}/log`), enabled: !!id });

export const useMilestone = (id: string | undefined) =>
  useQuery({ queryKey: ['milestone', id], queryFn: () => api<MilestoneDetail>('GET', `/api/milestones/${encodeURIComponent(id!)}`), enabled: !!id });

export const useOverview = () => useQuery({ queryKey: ['overview'], queryFn: () => api<Overview>('GET', '/api/overview') });

export interface UpdatesOpts {
  project?: string;
  actor?: 'all' | 'agents' | 'you';
  since?: string;
  limit?: number;
}
export const useUpdates = (opts: UpdatesOpts = {}) =>
  useQuery({
    queryKey: ['updates', { project: opts.project, actor: opts.actor }],
    queryFn: () => {
      const q = new URLSearchParams();
      if (opts.project) q.set('project', opts.project);
      if (opts.actor) q.set('actor', opts.actor);
      if (opts.since) q.set('since', opts.since);
      if (opts.limit) q.set('limit', String(opts.limit));
      const qs = q.toString();
      return api<UpdateRow[]>('GET', `/api/updates${qs ? `?${qs}` : ''}`);
    },
  });

export const useSearch = (q: string, opts: { perType?: number; type?: SearchType } = {}) =>
  useQuery({
    queryKey: ['search', q, opts.perType ?? null, opts.type ?? null],
    queryFn: () => {
      const p = new URLSearchParams({ q });
      if (opts.perType) p.set('per_type', String(opts.perType));
      if (opts.type) p.set('type', opts.type);
      return api<SearchHit[]>('GET', `/api/search?${p}`);
    },
    enabled: q.trim().length > 0,
    placeholderData: keepPreviousData,
  });

export const useSearchTotal = (q: string) =>
  useQuery({
    queryKey: ['search-results', 'total', q],
    queryFn: () => api<SearchResult>('GET', `/api/search/results?q=${encodeURIComponent(q)}&limit=0`),
    enabled: q.trim().length > 0,
  });

export const SEARCH_PAGE = 50;

export const useSearchResults = (s: SearchUrlState) => {
  const qs = searchQuery({ ...s, task: undefined, taskIn: undefined, tab: undefined });
  return useInfiniteQuery({
    queryKey: ['search-results', qs],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api<SearchResult>('GET', `/api/search/results?${qs}&limit=${SEARCH_PAGE}&offset=${pageParam * SEARCH_PAGE}`),
    getNextPageParam: (last, all) => (all.length * SEARCH_PAGE < last.total ? all.length : undefined),
    enabled: s.q.trim().length > 0,
    placeholderData: keepPreviousData,
  });
};

export const useSettings = () => useQuery({ queryKey: ['settings'], queryFn: () => api<PublicSettings>('GET', '/api/settings') });

export type BadgeCounts = { inbox: number; overdue: number; review: number };
export const useBadge = (enabled = true) => useQuery({ queryKey: ['badge'], queryFn: () => api<BadgeCounts>('GET', '/api/badge'), enabled });

export type BackupItem = { file: string; at: string; bytes: number };
export const useBackups = () => useQuery({ queryKey: ['backups'], queryFn: () => api<{ dir: string | null; items: BackupItem[] }>('GET', '/api/backups') });

export type VerifyResult = { ok: boolean; first?: string; at: string };
export type StorageInfo = { dbPath: string; dbBytes: number; backupBytes: number; lastVerify: VerifyResult | null };
export const useStorage = () => useQuery({ queryKey: ['storage'], queryFn: () => api<StorageInfo>('GET', '/api/storage') });

export const useInfo = () =>
  useQuery({ queryKey: ['info'], queryFn: () => api<{ dbPath: string | null; version: string | null; port: number; configuredPort: number }>('GET', '/api/info') });

export interface McpConnect {
  endpoint: string;
  token: string;
  snippets: { claudeCode: string; codex: string; cursor: string; geminiCli: string; claudeDesktop: string; chatgpt: string; other: string };
}
export const useMcpConnect = () => useQuery({ queryKey: ['mcpConnect'], queryFn: () => api<McpConnect>('GET', '/api/mcp/connect') });
export const useRotateToken = () => useMutation({ mutationFn: () => api<McpConnect>('POST', '/api/mcp/token/rotate'), ...mut });

export const useInbox = () =>
  useQuery({ queryKey: ['inbox'], queryFn: () => api<{ count: number; items: { id: string; text: string; by: string; at: string; title: string; lines: number; demo?: boolean }[] }>('GET', '/api/inbox') });

export const useTemplates = () => useQuery({ queryKey: ['templates'], queryFn: () => api<TemplateInfo[]>('GET', '/api/templates') });

export interface AgentClient {
  name: string;
  firstSeen: string;
  lastSeen: string;
  calls: number;
}
export type TokenName = { name: string; norm: string; status: 'pending' | 'allowed' | 'denied'; firstSeen: string };
export type AgentToken = { id: string; label: string; legacy: boolean; createdAt: string; revokedAt: string | null; lastUsedAt: string | null; calls: number; names: TokenName[] };
export const useAgentTokens = () => useQuery({ queryKey: ['agentTokens'], queryFn: () => api<AgentToken[]>('GET', '/api/agents/tokens'), refetchInterval: 3000 });
export const useCreateAgentToken = () =>
  useMutation({ mutationFn: (label: string) => api<McpConnect & { id: string; label: string }>('POST', '/api/agents/tokens', { label }), ...mut });

export const useAgents = () => useQuery({ queryKey: ['agents'], queryFn: () => api<AgentClient[]>('GET', '/api/agents') });

export interface DayPlanRow {
  date: string;
  taskId: string;
  ord: number;
  when: string | null;
}
export const useDayPlan = (date: string) =>
  useQuery({ queryKey: ['dayPlan', date], queryFn: () => api<DayPlanRow[]>('GET', `/api/day-plan/${date}`) });

export const useBackup = () =>
  useQuery({ queryKey: ['backup'], queryFn: () => api<{ last: { file: string; at: string } | null }>('GET', '/api/backup') });

export interface CreateProjectBody {
  name: string;
  slug?: string;
  color?: string | null;
  vaultNote?: string | null;
  repo?: string | null;
  github?: string | null;
  areas?: { name: string; color?: string | null }[];
  firstMilestone?: { name: string; start: string; due: string };
  template?: string;
  startDate?: string;
}
export const useCreateProject = () => useMutation({ mutationFn: (b: CreateProjectBody) => api<Project>('POST', '/api/projects', b), ...mut });

export interface ConfigureProjectBody {
  name?: string;
  color?: string | null;
  status?: 'active' | 'done' | 'dropped';
  vaultNote?: string | null;
  repo?: string | null;
  github?: string | null;
  defaultPriority?: Priority;
  defaultExecutor?: Executor;
  areas?: { id?: string; name: string; color?: string | null }[];
  labels?: string[];
}
export const useConfigureProject = () =>
  useMutation({ mutationFn: (v: { slug: string; patch: ConfigureProjectBody }) => api<Project>('PATCH', `/api/projects/${encodeURIComponent(v.slug)}`, v.patch), ...mut });

export interface MilestoneBody {
  name: string;
  start: string;
  due: string;
  status?: 'planned' | 'active' | 'done';
  description?: string | null;
  color?: string;
}
export const useCreateMilestone = (o?: InlineErrorOpt) =>
  useMutation({ mutationFn: (v: { slug: string; body: MilestoneBody }) => api<Milestone>('POST', `/api/projects/${encodeURIComponent(v.slug)}/milestones`, v.body), ...mutFor(o) });
export const useUpdateMilestone = (o?: InlineErrorOpt) =>
  useMutation({ mutationFn: (v: { id: string; patch: Partial<MilestoneBody> }) => api<Milestone>('PATCH', `/api/milestones/${encodeURIComponent(v.id)}`, v.patch), ...mutFor(o) });

export interface TaskBody {
  title: string;
  description?: string | null;
  area?: string | null;
  start?: string | null;
  end?: string | null;
  priority?: Priority;
  executor?: Executor;
  important?: boolean;
  labels?: string[];
  status?: TaskStatus;
}
export interface CreateTaskBody extends TaskBody {
  todos?: { title: string; after?: number[] }[];
  after?: string[];
  links?: { url: string; title?: string; kind?: Attachment['kind'] }[];
}
export const useCreateTask = () =>
  useMutation({ mutationFn: (v: { milestoneId: string; body: CreateTaskBody }) => api<Task>('POST', `/api/milestones/${encodeURIComponent(v.milestoneId)}/tasks`, v.body), ...mut });
export const useUpdateTask = () =>
  useMutation({
    mutationFn: (v: { id: string; patch: Partial<TaskBody> & { milestoneId?: string } }) => api<Task>('PATCH', `/api/tasks/${encodeURIComponent(v.id)}`, v.patch),
    ...mut,
  });

export const useReschedule = () =>
  useMutation({
    mutationFn: (v: { id: string; start: string; end: string; reason?: string }) =>
      api<unknown>('POST', `/api/tasks/${encodeURIComponent(v.id)}/reschedule`, { start: v.start, end: v.end, reason: v.reason, cascade: false }),
    ...mut,
  });

export const useReview = () =>
  useMutation({
    mutationFn: (v: { id: string; decision: 'accept' | 'send_back'; note?: string | null }) =>
      api<Task>('POST', `/api/tasks/${encodeURIComponent(v.id)}/review`, { decision: v.decision, note: v.note }),
    ...mut,
  });

export const useSetResume = () =>
  useMutation({ mutationFn: (v: { id: string; note: string | null }) => api<Task>('PUT', `/api/tasks/${encodeURIComponent(v.id)}/resume`, { note: v.note }), ...mut });

export const useAddLog = () =>
  useMutation({ mutationFn: (v: { taskId: string; text: string }) => api<LogRow>('POST', `/api/tasks/${encodeURIComponent(v.taskId)}/log`, { text: v.text }), ...mut });
export const useEditLog = () =>
  useMutation({ mutationFn: (v: { id: string; text: string }) => api<LogRow>('PATCH', `/api/log/${encodeURIComponent(v.id)}`, { text: v.text }), ...mut });
export const useDeleteLog = () => useMutation({ mutationFn: (id: string) => api<{ ok: true }>('DELETE', `/api/log/${encodeURIComponent(id)}`), ...mut });

export const usePlanDay = () =>
  useMutation({
    mutationFn: (v: { date: string; items: { taskId: string; when?: string | null }[] }) => api<DayPlanRow[]>('PUT', `/api/day-plan/${v.date}`, { items: v.items }),
    ...mut,
  });

export const useCapture = () => useMutation({ mutationFn: (text: string) => api<InboxItem>('POST', '/api/inbox', { text }), ...mut });

export type TriageTarget = { as: 'task'; milestoneId: string; task?: Partial<CreateTaskBody> } | { as: 'todo'; taskId: string } | { as: 'dismiss' };
export const useTriage = () =>
  useMutation({
    mutationFn: (v: { id: string; to: TriageTarget }) =>
      api<{ item: InboxItem; created?: { entity: 'task' | 'todo'; id: string } }>('POST', `/api/inbox/${encodeURIComponent(v.id)}/triage`, v.to),
    ...mut,
  });

export const useAddTodos = () =>
  useMutation({
    mutationFn: (v: { taskId: string; todos: { title: string; after?: number[] }[] }) => api<Todo[]>('POST', `/api/tasks/${encodeURIComponent(v.taskId)}/todos`, { todos: v.todos }),
    ...mut,
  });

export const usePatchTodo = () =>
  useMutation({
    mutationFn: (v: { id: string; patch: { done?: boolean; title?: string; after?: string[] } }) => api<Todo>('PATCH', `/api/todos/${encodeURIComponent(v.id)}`, v.patch),
    ...mut,
  });

export const useRemoveTodo = () => useMutation({ mutationFn: (id: string) => api<{ ok: true }>('DELETE', `/api/todos/${encodeURIComponent(id)}`), ...mut });

export type ReorderEntity = 'milestone' | 'task' | 'todo' | 'area' | 'project';
export const useReorder = () =>
  useMutation({ mutationFn: (v: { entity: ReorderEntity; ids: string[] }) => api<{ ok: true }>('POST', '/api/reorder', v), ...mut });

export const useAttach = () =>
  useMutation({
    mutationFn: (v: { taskId: string; role: 'context' | 'deliverable'; url: string; title?: string | null; kind?: Attachment['kind']; state?: string | null }) => {
      const { taskId, ...body } = v;
      return api<Attachment>('POST', `/api/tasks/${encodeURIComponent(taskId)}/attachments`, body);
    },
    ...mut,
  });
export const useUpdateAttachment = (o?: InlineErrorOpt) =>
  useMutation({
    mutationFn: (v: { id: string; patch: { title?: string | null; url?: string } }) => api<Attachment>('PATCH', `/api/attachments/${encodeURIComponent(v.id)}`, v.patch),
    ...mutFor(o),
  });
export const useDetach = () => useMutation({ mutationFn: (id: string) => api<{ ok: true }>('DELETE', `/api/attachments/${encodeURIComponent(id)}`), ...mut });

export const useAddDependency = () =>
  useMutation({
    mutationFn: (v: { fromTaskId: string; taskId?: string; milestoneId?: string }) => api<unknown>('POST', '/api/dependencies', v),
    ...mut,
  });
export const useRemoveDependency = () => useMutation({ mutationFn: (id: string) => api<{ ok: true }>('DELETE', `/api/dependencies/${encodeURIComponent(id)}`), ...mut });

export const useDeleteProject = (o?: InlineErrorOpt) =>
  useMutation({ mutationFn: (v: { slug: string; confirm: string }) => api<{ ok: true }>('DELETE', `/api/projects/${encodeURIComponent(v.slug)}`, { confirm: v.confirm }), ...mutFor(o) });

export type ArchivableEntity = 'project' | 'milestone' | 'task' | 'todo';
export const useArchive = () =>
  useMutation({ mutationFn: (v: { entity: ArchivableEntity; id: string }) => api<{ ok: true }>('POST', '/api/archive', v), ...mut });
export const useRestore = () =>
  useMutation({ mutationFn: (v: { entity: ArchivableEntity; id: string }) => api<{ ok: true }>('POST', '/api/restore', v), ...mut });

export const useRevert = (o?: InlineErrorOpt) =>
  useMutation({ mutationFn: (eventId: string) => api<unknown>('POST', `/api/events/${encodeURIComponent(eventId)}/revert`), ...mutFor(o) });

export const usePatchSettings = (o?: InlineErrorOpt) =>
  useMutation({ mutationFn: (patch: Partial<Omit<PublicSettings, 'mcp_token_set'>> & Record<string, unknown>) => api<PublicSettings>('PATCH', '/api/settings', patch), ...mutFor(o) });

export const useBackupNow = () =>
  useMutation({ mutationFn: () => api<{ last: { file: string; at: string } | null }>('POST', '/api/backup'), ...mut });

export interface Onboarding {
  showIntro: boolean;
  demoExists: boolean;
  demoSlug: string | null;
}
export const useOnboarding = () => useQuery({ queryKey: ['onboarding'], queryFn: () => api<Onboarding>('GET', '/api/onboarding') });
export const useAddDemo = () => useMutation({ mutationFn: () => api<Project>('POST', '/api/demo'), ...mut });
export const useRemoveDemo = (o?: InlineErrorOpt) => useMutation({ mutationFn: () => api<void>('DELETE', '/api/demo'), ...mutFor(o) });
