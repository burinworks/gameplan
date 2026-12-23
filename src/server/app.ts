import type { DatabaseSync } from 'node:sqlite';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono, type Context } from 'hono';
import { streamSSE } from 'hono/streaming';
import { onboardingInfo } from '../demo/boot.js';
import type { Notice } from '../notify.js';
import { FILE_RE } from '../backup.js';
import { importJson, summarize } from '../import.js';
import { moveDb, optimize, PINNED_MESSAGE, storageInfo, verify } from '../storage.js';
import { eraseAll } from '../maintenance.js';
import { addDays, asWeekStart, isDate, type Clock } from '../clock.js';
import { connectInfo, ensureMcpToken, newToken } from '../mcp/connect.js';
import { createAgentToken, decide, deleteAgentToken, listAgentTokens, reviveLegacy, setRevoked } from '../mcp/tokens.js';
import { exportCsv, exportJson, exportMarkdown } from '../export.js';
import { archivedMilestones, getDayPlan, home, inbox, listProjects, milestoneDetail, overview, projectTree, taskDetail, timeline, updates, badgeCounts } from '../domain/queries.js';
import { rescheduleTask } from '../domain/reschedule.js';
import { revert } from '../domain/revert.js';
import { search } from '../domain/search.js';
import { searchAll, SEARCH_TYPES } from '../domain/search-all.js';
import { parseSearchParams } from '../domain/search-params.js';
import { getSettings, publicSettings } from '../domain/settings.js';
import type { Store, TriageTarget } from '../domain/store.js';
import { listTemplates } from '../domain/templates.js';
import { GameplanError, PROJECT_STATUS, type Ctx, type EventRow, type LogEntry, type ProjectStatus, type SearchType } from '../domain/types.js';

export interface Backups {
  last(): { file: string; at: string } | null;
  now(): { file: string; at: string } | null;
  list(): { dir: string; items: { file: string; at: string; bytes: number }[] };
}

export interface AppDeps {
  store: Store;
  db: DatabaseSync;
  clock: Clock;
  backups?: Backups;
  extend?: (app: Hono) => void;
  uiDir?: string;
  dbPath?: string;
  version?: string;
  port?: number;
  notices?: { on(fn: (n: Notice) => void): () => void };
  storage?: { dbPath: string; pointerFile: string; backupDir: () => string; pinned?: boolean };
}

const YOU: Ctx = { actor: 'you' };
const STATUS = { not_found: 404, invalid: 400, conflict: 409, forbidden: 403 } as const;

async function body<T = Record<string, unknown>>(c: Context): Promise<T> {
  const raw = await c.req.text();
  if (!raw.trim()) return {} as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new GameplanError('invalid', 'request body must be valid JSON');
  }
}

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', 'tauri.localhost']);
const hostName = (host: string): string => host.replace(/:\d+$/, '').toLowerCase();
function originAllowed(origin: string): boolean {
  if (origin === 'tauri://localhost') return true;
  const m = /^https?:\/\/([^/:]+|\[::1\])(:\d+)?$/i.exec(origin);
  return !!m && LOCAL_HOSTS.has(m[1]!.toLowerCase());
}

const logRow = (e: LogEntry) => ({ id: e.id, text: e.text, by: e.actor, at: e.createdAt, editedAt: e.editedAt });

export function createApp(deps: AppDeps): Hono {
  const { store, db } = deps;
  const app = new Hono();
  const today = () => store.today();
  let moving = false;
  const resyncSubs = new Set<() => void>();
  const resync = () => resyncSubs.forEach((f) => f());

  app.use('*', async (c, next) => {
    if (moving && c.req.method !== 'GET' && c.req.method !== 'HEAD') {
      return c.json({ error: { code: 'conflict', message: 'Gameplan is moving its database. It restarts in a moment.' } }, 409);
    }
    if (c.req.path === '/mcp' || c.req.path.startsWith('/mcp/')) return next();
    const host = c.req.header('host') ?? new URL(c.req.url).host;
    const deny = (message: string) => c.json({ error: { code: 'forbidden', message } }, 403);
    if (!LOCAL_HOSTS.has(hostName(host))) return deny('host not allowed');
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
      const origin = c.req.header('origin');
      if (origin !== undefined && !originAllowed(origin)) return deny('origin not allowed');
    }
    return next();
  });

  app.onError((err, c) => {
    if (err instanceof GameplanError) return c.json({ error: { code: err.code, message: err.message } }, STATUS[err.code]);
    console.error(err);
    return c.json({ error: { code: 'internal', message: err.message } }, 500);
  });

  app.get('/api/home', (c) => c.json(home(db, today(), getSettings(db))));
  app.get('/api/timeline', (c) => {
    const t = today();
    const from = c.req.query('from') ?? addDays(t, -10);
    const to = c.req.query('to') ?? addDays(t, 45);
    if (!isDate(from) || !isDate(to) || from > to) throw new GameplanError('invalid', 'from/to must be YYYY-MM-DD with from ≤ to');
    return c.json(timeline(db, t, from, to));
  });
  app.get('/api/projects', (c) => {
    const status = c.req.query('status') ?? 'active';
    if (status !== 'all' && !PROJECT_STATUS.includes(status as ProjectStatus)) throw new GameplanError('invalid', `status must be one of all, ${PROJECT_STATUS.join(', ')}`);
    return c.json(listProjects(db, today(), status as ProjectStatus | 'all'));
  });
  const archivedFlag = (c: Context): { archived: boolean } => ({ archived: ['1', 'true'].includes(c.req.query('archived') ?? '') });
  app.get('/api/projects/:slug', (c) => c.json(projectTree(db, c.req.param('slug'), today(), archivedFlag(c))));
  app.get('/api/projects/:slug/archived-milestones', (c) => c.json(archivedMilestones(db, c.req.param('slug'))));
  app.get('/api/milestones/:id', (c) => c.json(milestoneDetail(db, c.req.param('id'), today(), archivedFlag(c))));
  app.get('/api/tasks/:id', (c) => c.json(taskDetail(db, c.req.param('id'), today(), archivedFlag(c))));
  app.get('/api/tasks/:id/log', (c) => {
    const id = c.req.param('id');
    store.task(id);
    return c.json(store.logOf(id).map(logRow));
  });
  app.get('/api/overview', (c) => c.json(overview(db, today())));
  app.get('/api/updates', (c) => {
    const actor = c.req.query('actor') ?? 'all';
    if (!['all', 'agents', 'you'].includes(actor)) throw new GameplanError('invalid', 'actor must be all, agents or you');
    const limit = c.req.query('limit');
    return c.json(
      updates(db, {
        project: c.req.query('project') || undefined,
        since: c.req.query('since') || undefined,
        actor: actor as 'all' | 'agents' | 'you',
        limit: limit ? Number(limit) : undefined,
        tz: getSettings(db).time_zone,
      }),
    );
  });
  app.get('/api/search', (c) => {
    const p = new URLSearchParams(new URL(c.req.url).search);
    const num = (k: string) => {
      const v = p.get(k);
      if (v === null || v === '') return undefined;
      if (!/^\d+$/.test(v)) throw new GameplanError('invalid', `${k} must be a whole number`);
      return Number(v);
    };
    const type = p.get('type');
    if (type && !SEARCH_TYPES.includes(type as SearchType)) throw new GameplanError('invalid', `type must be one of ${SEARCH_TYPES.join(', ')}`);
    return c.json(search(db, p.get('q') ?? '', { limit: num('limit'), perType: num('per_type'), type: (type || undefined) as SearchType | undefined }));
  });
  app.get('/api/search/results', (c) =>
    c.json(searchAll(db, parseSearchParams(new URLSearchParams(new URL(c.req.url).search)), today(), asWeekStart(getSettings(db).week_start))),
  );
  app.get('/api/info', (c) => {
    const configuredPort = getSettings(db).port;
    return c.json({ dbPath: deps.dbPath ?? null, version: deps.version ?? null, port: deps.port ?? configuredPort, configuredPort, pid: process.pid });
  });
  app.get('/api/mcp/connect', (c) => c.json(connectInfo(`http://127.0.0.1:${deps.port ?? getSettings(db).port}/mcp`, ensureMcpToken(store))));
  app.post('/api/mcp/token/rotate', (c) => {
    reviveLegacy(db);
    store.setSettings(YOU, { mcp_token: newToken() });
    return c.json(connectInfo(`http://127.0.0.1:${deps.port ?? getSettings(db).port}/mcp`, ensureMcpToken(store)));
  });
  app.get('/api/settings', (c) => c.json(publicSettings(getSettings(db))));
  app.get('/api/day-plan/:date', (c) => {
    const date = c.req.param('date');
    if (!isDate(date)) throw new GameplanError('invalid', 'date must be YYYY-MM-DD');
    return c.json(getDayPlan(db, date));
  });
  app.get('/api/inbox', (c) => c.json(inbox(db)));
  app.get('/api/badge', (c) => c.json(badgeCounts(db, today())));
  app.get('/api/onboarding', (c) => c.json(onboardingInfo(db, getSettings(db))));
  app.post('/api/demo', (c) => c.json(store.addDemo(YOU), 201));
  app.delete('/api/demo', (c) => {
    store.removeDemo(YOU);
    return c.body(null, 204);
  });
  app.get('/api/templates', (c) => c.json(listTemplates()));
  app.get('/api/agents/tokens', (c) => c.json(listAgentTokens(db)));
  app.post('/api/agents/tokens', async (c) => {
    const { label } = await body<{ label?: unknown }>(c);
    if (typeof label !== 'string') throw new GameplanError('invalid', 'label must be a string');
    const made = createAgentToken(db, deps.clock, label);
    const info = connectInfo(`http://127.0.0.1:${deps.port ?? getSettings(db).port}/mcp`, made.token);
    return c.json({ ...info, id: made.id, label: label.trim() }, 201);
  });
  app.post('/api/agents/tokens/:id/revoke', async (c) => {
    const { revoked } = await body<{ revoked?: unknown }>(c);
    if (typeof revoked !== 'boolean') throw new GameplanError('invalid', 'revoked must be true or false');
    return c.json(setRevoked(db, deps.clock, c.req.param('id'), revoked));
  });
  app.delete('/api/agents/tokens/:id', (c) => {
    deleteAgentToken(db, c.req.param('id'));
    return c.body(null, 204);
  });
  app.post('/api/agents/tokens/:id/decide', async (c) => {
    const { norm, status } = await body<{ norm?: unknown; status?: unknown }>(c);
    if (typeof norm !== 'string' || (status !== 'allowed' && status !== 'denied')) throw new GameplanError('invalid', 'norm and status (allowed or denied) are required');
    return c.json(decide(db, deps.clock, c.req.param('id'), norm, status));
  });
  app.get('/api/agents', (c) => c.json(db.prepare('SELECT name, first_seen AS firstSeen, last_seen AS lastSeen, calls FROM agent_clients ORDER BY last_seen DESC').all()));
  app.get('/api/export', (c) => {
    const format = c.req.query('format') ?? 'json';
    const project = c.req.query('project') || undefined;
    if (project) store.project(project);
    const name = `gameplan${project ? `-${project}` : ''}-${today()}`;
    if (format === 'md') {
      c.header('content-disposition', `attachment; filename="${name}.md"`);
      return c.body(exportMarkdown(db, project), 200, { 'content-type': 'text/markdown; charset=utf-8' });
    }
    if (format === 'csv') {
      c.header('content-disposition', `attachment; filename="${name}.csv"`);
      return c.body(exportCsv(db), 200, { 'content-type': 'text/csv; charset=utf-8' });
    }
    if (format !== 'json') throw new GameplanError('invalid', 'format must be json, md or csv');
    c.header('content-disposition', `attachment; filename="${name}.json"`);
    const data = exportJson(db);
    data.tables.settings = (data.tables.settings as { key: string; value_json: string }[]).map((r) =>
      r.key === 'mcp_token' && r.value_json !== 'null' ? { ...r, value_json: JSON.stringify('(set)') } : r,
    );
    if (project) {
      const p = store.project(project);
      const ms = new Set((data.tables.milestones as { id: string; project_id: string }[]).filter((m) => m.project_id === p.id).map((m) => m.id));
      const ts = new Set((data.tables.tasks as { id: string; milestone_id: string }[]).filter((t) => ms.has(t.milestone_id)).map((t) => t.id));
      const t = data.tables;
      data.tables = {
        projects: t.projects!.filter((x) => (x as { id: string }).id === p.id),
        areas: t.areas!.filter((x) => (x as { project_id: string }).project_id === p.id),
        milestones: t.milestones!.filter((x) => ms.has((x as { id: string }).id)),
        tasks: t.tasks!.filter((x) => ts.has((x as { id: string }).id)),
        todos: t.todos!.filter((x) => ts.has((x as { task_id: string }).task_id)),
        dependencies: t.dependencies!.filter((x) => ts.has((x as { from_task_id: string }).from_task_id)),
        task_log: t.task_log!.filter((x) => ts.has((x as { task_id: string }).task_id)),
        attachments: t.attachments!.filter((x) => ts.has((x as { task_id: string }).task_id)),
        events: t.events!.filter((x) => (x as { project_id: string | null }).project_id === p.id),
      };
    }
    return c.json(data);
  });
  app.get('/api/backup', (c) => c.json({ last: deps.backups?.last() ?? null }));
  app.get('/api/backups', (c) => c.json(deps.backups?.list() ?? { dir: null, items: [] }));
  const backupFile = (c: Context) => {
    const file = c.req.param('file') ?? '';
    if (!FILE_RE.test(file) || !deps.backups) throw new GameplanError('invalid', 'not a backup file');
    const path = join(deps.backups.list().dir, file);
    if (!existsSync(path)) throw new GameplanError('not_found', 'backup not found');
    try {
      return JSON.parse(readFileSync(path, 'utf8')) as unknown;
    } catch {
      throw new GameplanError('invalid', 'This backup cannot be read');
    }
  };
  app.get('/api/backups/:file/summary', (c) => c.json(summarize(backupFile(c))));
  app.post('/api/backups/:file/restore', (c) => {
    const data = backupFile(c);
    deps.backups!.now();
    const r = importJson(db, data, 'replace', today());
    resync();
    return c.json(r);
  });
  const storage = () => {
    if (!deps.storage) throw new GameplanError('invalid', 'storage is not configured');
    return deps.storage;
  };
  app.get('/api/storage', (c) => c.json(storageInfo(db, storage().dbPath, storage().backupDir())));
  app.post('/api/storage/verify', (c) => c.json(verify(db, deps.clock)));
  app.post('/api/storage/optimize', (c) => c.json(optimize(db, storage().dbPath)));
  app.post('/api/storage/move', async (c) => {
    const { dir } = await body<{ dir?: unknown }>(c);
    if (typeof dir !== 'string' || !dir.startsWith('/') || dir.includes('\0')) throw new GameplanError('invalid', 'dir must be an absolute folder path');
    const st = storage();
    if (st.pinned) throw new GameplanError('conflict', PINNED_MESSAGE);
    moving = true;
    try {
      const r = moveDb(db, st.dbPath, dir, st.pointerFile);
      return c.json({ restart: true, dbPath: r.dbPath });
    } catch (err) {
      moving = false;
      throw err;
    }
  });
  app.post('/api/erase', async (c) => {
    const { confirm } = await body<{ confirm?: unknown }>(c);
    if (confirm !== 'erase') throw new GameplanError('invalid', 'type erase to confirm');
    deps.backups?.now();
    eraseAll(db);
    resync();
    return c.json({ ok: true });
  });
  app.post('/api/import', async (c) => {
    const mode = c.req.query('mode');
    if (mode !== 'merge' && mode !== 'replace') throw new GameplanError('invalid', 'mode must be merge or replace');
    const data = await body<unknown>(c);
    if (mode === 'replace') deps.backups?.now();
    const r = importJson(db, data, mode, today());
    resync();
    return c.json(r);
  });

  app.post('/api/projects', async (c) => c.json(store.createProject(YOU, await body(c)), 201));
  app.patch('/api/projects/:slug', async (c) => c.json(store.configureProject(YOU, c.req.param('slug'), await body(c))));
  app.delete('/api/projects/:slug', async (c) => {
    store.deleteProject(YOU, c.req.param('slug'), (await body<{ confirm?: string }>(c)).confirm as string);
    return c.json({ ok: true });
  });
  app.post('/api/projects/:slug/milestones', async (c) => c.json(store.createMilestone(YOU, c.req.param('slug'), await body(c)), 201));
  app.patch('/api/milestones/:id', async (c) => c.json(store.updateMilestone(YOU, c.req.param('id'), await body(c))));
  app.post('/api/milestones/:id/tasks', async (c) => c.json(store.createTask(YOU, c.req.param('id'), await body(c)), 201));
  app.patch('/api/tasks/:id', async (c) => c.json(store.updateTask(YOU, c.req.param('id'), await body(c))));
  app.post('/api/tasks/:id/reschedule', async (c) => {
    const b = await body<{ start: string; end: string; reason?: string; cascade?: boolean }>(c);
    return c.json(rescheduleTask(store, YOU, c.req.param('id'), b));
  });
  app.post('/api/tasks/:id/review', async (c) => c.json(store.reviewTask(YOU, c.req.param('id'), await body(c))));
  app.put('/api/tasks/:id/resume', async (c) => {
    const b = await body<{ note?: string | null }>(c);
    return c.json(store.setResumeNote(YOU, c.req.param('id'), b.note ?? null));
  });
  app.post('/api/tasks/:id/log', async (c) => c.json(logRow(store.addLogEntry(YOU, c.req.param('id'), (await body<{ text?: string }>(c)).text as string)), 201));
  app.patch('/api/log/:id', async (c) => c.json(logRow(store.editLogEntry(YOU, c.req.param('id'), (await body<{ text?: string }>(c)).text as string))));
  app.delete('/api/log/:id', (c) => {
    store.deleteLogEntry(YOU, c.req.param('id'));
    return c.json({ ok: true });
  });
  app.put('/api/day-plan/:date', async (c) => {
    const b = await body<unknown>(c);
    const items = Array.isArray(b) ? b : (b as { items?: unknown }).items;
    return c.json(store.planDay(YOU, c.req.param('date'), items as never));
  });
  app.post('/api/inbox', async (c) => c.json(store.capture(YOU, (await body<{ text: string }>(c)).text), 201));
  app.post('/api/inbox/:id/triage', async (c) => c.json(store.triageInbox(YOU, c.req.param('id'), await body<TriageTarget>(c))));
  app.post('/api/tasks/:id/todos', async (c) => {
    const b = await body<unknown>(c);
    const items = Array.isArray(b) ? b : (b as { todos?: unknown }).todos;
    return c.json(store.addTodos(YOU, c.req.param('id'), items as never), 201);
  });
  app.patch('/api/todos/:id', async (c) => {
    const id = c.req.param('id');
    const b = await body<{ done?: boolean; title?: string; after?: string[] }>(c);
    if (b.done !== undefined && typeof b.done !== 'boolean') throw new GameplanError('invalid', 'done must be a boolean');
    store.tx(() => {
      if (b.done !== undefined) store.setTodoDone(YOU, id, b.done);
      if (b.title !== undefined || b.after !== undefined) store.updateTodo(YOU, id, { title: b.title, after: b.after });
    });
    return c.json(store.todo(id));
  });
  app.delete('/api/todos/:id', (c) => {
    store.removeTodo(YOU, c.req.param('id'));
    return c.json({ ok: true });
  });
  app.post('/api/reorder', async (c) => {
    const b = await body<{ entity: never; ids: string[] }>(c);
    store.reorder(YOU, b.entity, b.ids);
    return c.json({ ok: true });
  });
  app.post('/api/tasks/:id/attachments', async (c) => c.json(store.attach(YOU, c.req.param('id'), await body(c)), 201));
  app.patch('/api/attachments/:id', async (c) => c.json(store.updateAttachment(YOU, c.req.param('id'), await body(c))));
  app.delete('/api/attachments/:id', (c) => {
    store.detach(YOU, c.req.param('id'));
    return c.json({ ok: true });
  });
  const addDep = (from: string, b: { taskId?: string; milestoneId?: string }) => {
    const target = b.taskId ? { taskId: b.taskId } : b.milestoneId ? { milestoneId: b.milestoneId } : null;
    if (!target) throw new GameplanError('invalid', 'give taskId or milestoneId');
    return store.addDependency(YOU, from, target);
  };
  app.post('/api/dependencies', async (c) => {
    const b = await body<{ fromTaskId: string; taskId?: string; milestoneId?: string }>(c);
    return c.json(addDep(b.fromTaskId, b), 201);
  });
  app.post('/api/tasks/:id/dependencies', async (c) => c.json(addDep(c.req.param('id'), await body(c)), 201));
  app.delete('/api/dependencies/:id', (c) => {
    store.removeDependency(YOU, c.req.param('id'));
    return c.json({ ok: true });
  });
  app.post('/api/archive', async (c) => {
    const b = await body<{ entity: never; id: string }>(c);
    store.archive(YOU, b.entity, b.id);
    return c.json({ ok: true });
  });
  app.post('/api/restore', async (c) => {
    const b = await body<{ entity: never; id: string }>(c);
    store.restore(YOU, b.entity, b.id);
    return c.json({ ok: true });
  });
  app.post('/api/events/:id/revert', (c) => c.json(revert(store, YOU, c.req.param('id'))));
  app.patch('/api/settings', async (c) => c.json(publicSettings(store.setSettings(YOU, await body(c)))));
  app.post('/api/backup', (c) => {
    if (!deps.backups) throw new GameplanError('invalid', 'backups are not configured');
    return c.json({ last: deps.backups.now() });
  });

  app.get('/events', (c) => {
    const queue: ({ event: 'change'; e: EventRow } | { event: 'notice'; n: Notice } | { event: 'resync' })[] = [];
    let wake: (() => void) | null = null;
    const offChange = store.onChange((e) => {
      queue.push({ event: 'change', e });
      wake?.();
    });
    const offNotice = c.req.query('notices') !== '1' ? undefined : deps.notices?.on((n) => {
      queue.push({ event: 'notice', n });
      wake?.();
    });
    const onResync = () => {
      queue.push({ event: 'resync' });
      wake?.();
    };
    resyncSubs.add(onResync);
    const off = () => {
      offChange();
      offNotice?.();
      resyncSubs.delete(onResync);
    };
    return streamSSE(c, async (stream) => {
      let open = true;
      stream.onAbort(() => {
        open = false;
        off();
        wake?.();
      });
      c.req.raw.signal.addEventListener('abort', () => {
        open = false;
        off();
        wake?.();
      });
      const heartbeat = setInterval(() => void stream.writeSSE({ event: 'ping', data: '' }).catch(() => {}), 25_000);
      try {
        await stream.writeSSE({ event: 'ready', data: JSON.stringify({ today: today() }) });
        while (open) {
          while (queue.length) {
            const item = queue.shift()!;
            if (item.event === 'change') await stream.writeSSE({ event: 'change', id: item.e.id, data: JSON.stringify(item.e) });
            else if (item.event === 'notice') await stream.writeSSE({ event: 'notice', data: JSON.stringify(item.n) });
            else await stream.writeSSE({ event: 'resync', data: '' });
          }
          if (!open) break;
          await new Promise<void>((r) => (wake = r));
          wake = null;
        }
      } finally {
        clearInterval(heartbeat);
        off();
      }
    });
  });

  deps.extend?.(app);
  if (deps.uiDir) {
    const root = deps.uiDir;
    const skip = (p: string) => p.startsWith('/api') || p.startsWith('/events') || p.startsWith('/mcp');
    const files = serveStatic({ root });
    app.get('*', async (c, next) => {
      if (skip(c.req.path)) return next();
      const res = await files(c, next);
      if (res?.status === 200) res.headers.set('Cache-Control', c.req.path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
      return res;
    });
    app.get('*', async (c, next) => {
      const p = c.req.path;
      if (skip(p) || /\.[^/]+$/.test(p)) return next();
      c.header('Cache-Control', 'no-cache');
      return c.html(readFileSync(join(root, 'index.html'), 'utf8'));
    });
  }
  app.notFound((c) => c.json({ error: { code: 'not_found', message: `no route ${c.req.method} ${c.req.path}` } }, 404));
  return app;
}
