import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db/open.js';
import { rescheduleTask } from '../src/domain/reschedule.js';
import { registerTools } from '../src/mcp/tools.js';
import { createApp } from '../src/server/app.js';
import { setup, YOU } from './helpers.js';

const MSG = 'Project is archived — unarchive it first';

async function world() {
  const s = setup('2026-11-29T09:00:00Z');
  s.store.createProject(YOU, { name: 'X', slug: 'x', firstMilestone: { name: 'M', start: '2026-11-01', due: '2026-12-20' } });
  const ms = (s.db.prepare('SELECT id FROM milestones').get() as { id: string }).id;
  const task = s.store.createTask(YOU, ms, { title: 'T', start: '2026-11-30', end: '2026-12-02', todos: [{ title: 'a' }, { title: 'b' }] });
  const other = s.store.createTask(YOU, ms, { title: 'U', start: '2026-12-03', end: '2026-12-04' });
  const todo = s.store.todosOf(task.id)[0]!;
  const project = s.store.project('x');
  const app = createApp({ store: s.store, db: s.db, clock: s.clock });
  const http = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as any };
  };
  const server = new McpServer({ name: 'gameplan', version: '0.1.0' });
  registerTools(server, { store: s.store, db: s.db, clock: s.clock, actor: () => 'ai:codex' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: 'codex', version: '1.0.0' });
  await client.connect(b);
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    return { isError: r.isError === true, text: r.content[0]!.text };
  };
  return { ...s, ms, task, other, todo, project, http, call };
}

describe('archived projects are read-only', () => {
  it('every write is refused with 409 and the exact message', async () => {
    const w = await world();
    w.store.archive(YOU, 'project', w.project.id);
    const refused = async (res: Promise<{ status: number; body: any }>) => {
      const r = await res;
      expect(r.status).toBe(409);
      expect(r.body.error.message).toBe(MSG);
    };
    await refused(w.http('POST', `/api/milestones/${w.ms}/tasks`, { title: 'n' }));
    await refused(w.http('POST', `/api/tasks/${w.task.id}/todos`, [{ title: 'n' }]));
    await refused(w.http('POST', `/api/tasks/${w.task.id}/log`, { text: 'hi' }));
    await refused(w.http('PATCH', `/api/milestones/${w.ms}`, { name: 'renamed' }));
    await refused(w.http('PATCH', `/api/tasks/${w.task.id}`, { title: 'renamed' }));
    await refused(w.http('PATCH', `/api/todos/${w.todo.id}`, { done: true }));
    await refused(w.http('PATCH', '/api/projects/x', { name: 'renamed' }));
    await refused(w.http('POST', '/api/dependencies', { fromTaskId: w.task.id, taskId: w.other.id }));
    await refused(w.http('POST', `/api/tasks/${w.task.id}/attachments`, { role: 'context', url: 'https://example.com/a' }));
    await refused(w.http('POST', `/api/tasks/${w.task.id}/reschedule`, { start: '2026-12-01', end: '2026-12-03' }));
    await refused(w.http('POST', '/api/archive', { entity: 'task', id: w.task.id }));
    await refused(w.http('POST', '/api/restore', { entity: 'task', id: w.task.id }));
    await refused(w.http('POST', '/api/reorder', { entity: 'milestone', ids: [w.ms] }));
    await refused(w.http('POST', '/api/reorder', { entity: 'task', ids: [w.other.id, w.task.id] }));
    await refused(w.http('PUT', `/api/day-plan/2026-11-29`, [{ taskId: w.task.id }]));
    await refused(w.http('DELETE', `/api/todos/${w.todo.id}`));
    expect(() => rescheduleTask(w.store, YOU, w.task.id, { start: '2026-12-01', end: '2026-12-03' })).toThrow(MSG);
    const mcp = await w.call('update_todo', { id: w.todo.id, title: 'x' });
    expect(mcp.isError).toBe(true);
    expect(mcp.text).toContain(MSG);
    for (const [name, args] of [
      ['remove_todo', { id: w.todo.id }],
      ['reorder_todos', { task_id: w.task.id, ids: w.store.todosOf(w.task.id).map((t) => t.id) }],
    ] as const) {
      const r = await w.call(name, args);
      expect(r.isError, name).toBe(true);
      expect(r.text, name).toContain(MSG);
    }
  });

  it('GET needs ?archived=1; the tree carries archivedAt', async () => {
    const w = await world();
    w.store.archive(YOU, 'project', w.project.id);
    expect((await w.http('GET', '/api/projects/x')).status).toBe(404);
    const r = await w.http('GET', '/api/projects/x?archived=1');
    expect(r.status).toBe(200);
    expect(r.body.project.archivedAt).toBeTruthy();
    expect(r.body.milestones[0].tasks.map((t: { title: string }) => t.title)).toEqual(['T', 'U']);
    expect((await w.http('GET', `/api/tasks/${w.task.id}?archived=1`)).body.title).toBe('T');
    expect((await w.http('GET', `/api/tasks/${w.task.id}`)).status).toBe(404);
    expect((await w.http('GET', '/api/overview')).body.archived).toEqual([expect.objectContaining({ slug: 'x', tasks: 2, milestones: 1 })]);
  });

  it('restore unarchives and writes work again', async () => {
    const w = await world();
    w.store.archive(YOU, 'project', w.project.id);
    expect((await w.http('POST', '/api/restore', { entity: 'project', id: w.project.id })).status).toBe(200);
    expect((await w.http('POST', `/api/milestones/${w.ms}/tasks`, { title: 'n' })).status).toBe(201);
    expect((await w.http('GET', '/api/projects/x')).status).toBe(200);
  });

  it('reverting the archive is allowed', async () => {
    const w = await world();
    w.store.archive(YOU, 'project', w.project.id);
    const ev = w.db.prepare("SELECT id FROM events WHERE entity = 'project' AND kind = 'archived'").get() as { id: string };
    expect((await w.http('POST', `/api/events/${ev.id}/revert`)).status).toBe(200);
    expect(w.store.project('x').archivedAt).toBeNull();
  });

  it('paused is no longer a status', async () => {
    const w = await world();
    const r = await w.http('PATCH', '/api/projects/x', { status: 'paused' });
    expect(r.status).toBe(400);
    expect((await w.http('GET', '/api/projects?status=paused')).status).toBe(400);
    expect((await w.http('PATCH', '/api/settings', { show_paused: true })).status).toBe(400);
    expect(w.store.settings()).not.toHaveProperty('show_paused');
  });

  it('migration 004 turns a paused project into an archived active one', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'gp-m4p-')), 'g.db');
    const d = new DatabaseSync(path);
    d.exec('PRAGMA foreign_keys = ON');
    for (const f of ['001_init', '002_work', '003_colours_log']) {
      const sql = readFileSync(new URL(`../migrations/${f}.sql`, import.meta.url), 'utf8');
      if (sql.startsWith('-- gameplan: foreign_keys=off')) d.exec('PRAGMA foreign_keys = OFF');
      d.exec(sql);
      d.exec('PRAGMA foreign_keys = ON');
    }
    d.exec('PRAGMA user_version = 3');
    d.exec(`INSERT INTO projects(id, slug, name, status, status_changed_at, created_at) VALUES
      ('prj_1','p','P','paused','2026-11-20T09:00:00.000Z','2026-11-01'),
      ('prj_2','q','Q','active',NULL,'2026-11-01');`);
    d.close();
    const db = openDb(path);
    expect(db.prepare('SELECT slug, status, archived_at FROM projects ORDER BY slug').all()).toEqual([
      { slug: 'p', status: 'active', archived_at: '2026-11-20T09:00:00.000Z' },
      { slug: 'q', status: 'active', archived_at: null },
    ]);
  });
});

describe('agents and archived projects', () => {
  it('an agent cannot unarchive a project unless agents_can_archive is on', async () => {
    const w = await world();
    w.store.archive(YOU, 'project', w.project.id);
    const r = await w.call('restore', { entity: 'project', id: w.project.id });
    expect(r.isError).toBe(true);
    expect(r.text).toBe('forbidden: Only you can unarchive a project');
    expect(w.store.project('x', { archived: true }).archivedAt).not.toBeNull();
    expect(() => w.store.restore({ actor: 'ai:codex' }, 'project', w.project.id)).toThrow('Only you can unarchive a project');
    w.store.setSettings(YOU, { agents_can_archive: true });
    expect((await w.call('restore', { entity: 'project', id: w.project.id })).isError).toBe(false);
    expect(w.store.project('x').archivedAt).toBeNull();
  });

  it('reverting a change inside an archived project is refused', async () => {
    const w = await world();
    w.store.updateTask(YOU, w.task.id, { title: 'T2' });
    const ev = w.db.prepare("SELECT id FROM events WHERE entity = 'task' AND kind = 'updated' ORDER BY rowid DESC").get() as { id: string };
    w.store.archive(YOU, 'project', w.project.id);
    const r = await w.http('POST', `/api/events/${ev.id}/revert`);
    expect(r.status).toBe(409);
    expect(r.body.error.message).toBe(MSG);
  });
});
