import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { describe, expect, it } from 'vitest';
import { registerTools } from '../src/mcp/tools.js';
import { createApp } from '../src/server/app.js';
import { setup, YOU } from './helpers.js';

type Res = { isError?: boolean; content: { type: string; text: string }[] };

async function harness() {
  const s = setup();
  s.store.createProject(YOU, { name: 'Learn Studio', firstMilestone: { name: 'Proto', start: '2026-11-01', due: '2026-12-20' } });
  const msId = (s.db.prepare('SELECT id FROM milestones').get() as { id: string }).id;
  const task = s.store.createTask(YOU, msId, { title: 'Build', start: '2026-11-26', end: '2026-11-28', status: 'doing', todos: [{ title: 'a' }, { title: 'b', after: [0] }, { title: 'c', after: [1] }] });
  const todos = s.store.todosOf(task.id);
  const server = new McpServer({ name: 'gameplan', version: '0.1.0' });
  registerTools(server, { store: s.store, db: s.db, clock: s.clock, actor: () => `ai:${server.server.getClientVersion()?.name ?? 'unknown'}` });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: 'codex', version: '1.0.0' });
  await client.connect(b);
  const call = async (tool: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({ name: tool, arguments: args })) as Res;
    const text = r.content[0]?.text ?? '';
    let data: any = text;
    try {
      data = JSON.parse(text);
    } catch {
    }
    return { isError: r.isError === true, text, data };
  };
  const app = createApp({ store: s.store, db: s.db, clock: s.clock });
  const http = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as any };
  };
  return { ...s, call, http, task, todos: todos.map((t) => t.id) as [string, string, string] };
}

describe('edit to-dos in place', () => {
  it('update_todo renames and records the agent', async () => {
    const { call, task, todos, db } = await harness();
    const r = await call('update_todo', { id: todos[0], title: 'a (renamed)' });
    expect(r.isError).toBe(false);
    expect(r.data).toEqual({ id: todos[0], title: 'a (renamed)', state: 'open' });
    const t = await call('get_task', { id: task.id });
    expect(t.data.todos[0].title).toBe('a (renamed)');
    const ev = db.prepare("SELECT actor FROM events WHERE entity = 'todo' AND entity_id = ? AND kind = 'updated'").get(todos[0]) as { actor: string };
    expect(ev.actor).toBe('ai:codex');
  });

  it('update_todo with done ticks it in the same batch', async () => {
    const { call, todos, db } = await harness();
    const r = await call('update_todo', { id: todos[0], title: 'A', done: true });
    expect(r.data.state).toBe('done');
    const batches = db.prepare("SELECT DISTINCT batch_id FROM events WHERE entity = 'todo' AND entity_id = ? AND kind IN ('updated','todo_done')").all(todos[0]);
    expect(batches).toHaveLength(1);
  });

  it('update_todo refuses a cycle', async () => {
    const { call, todos } = await harness();
    const r = await call('update_todo', { id: todos[0], after: [todos[1]] });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('to-do cycle');
  });

  it('remove_todo on the last open to-do of a doing task sends it to review', async () => {
    const { call, task, todos, store } = await harness();
    store.setTodoDone(YOU, todos[0], true);
    store.setTodoDone(YOU, todos[1], true);
    const r = await call('remove_todo', { id: todos[2] });
    expect(r.data).toEqual({ ok: true });
    expect(store.task(task.id).status).toBe('review');
  });

  it('remove_todo drops the id from siblings so the next one unlocks', async () => {
    const { call, todos, store } = await harness();
    await call('remove_todo', { id: todos[0] });
    expect(store.todo(todos[1]).after).toEqual([]);
    const t = await call('get_task', { id: store.todo(todos[1]).taskId });
    expect(t.data.todos.map((x: { id: string; state: string }) => [x.id, x.state])).toEqual([
      [todos[1], 'open'],
      [todos[2], 'locked'],
    ]);
  });

  it('reorder_todos needs every live to-do', async () => {
    const { call, task, todos } = await harness();
    const bad = await call('reorder_todos', { task_id: task.id, ids: [todos[2], todos[0]] });
    expect(bad.isError).toBe(true);
    expect(bad.text).toMatch(/^invalid:/);
    const ok = await call('reorder_todos', { task_id: task.id, ids: [todos[2], todos[0], todos[1]] });
    expect(ok.data).toEqual({ ok: true });
    const t = await call('get_task', { id: task.id });
    expect(t.data.todos.map((x: { id: string }) => x.id)).toEqual([todos[2], todos[0], todos[1]]);
  });

  it('DELETE /api/todos/:id removes it; reverting the event restores it', async () => {
    const { http, task, todos, db } = await harness();
    const del = await http('DELETE', `/api/todos/${todos[1]}`);
    expect(del.status).toBe(200);
    const t = await http('GET', `/api/tasks/${task.id}`);
    expect(t.body.todos.map((x: { id: string }) => x.id)).toEqual([todos[0], todos[2]]);
    const ev = db.prepare("SELECT id FROM events WHERE entity = 'todo' AND entity_id = ? AND kind = 'archived'").get(todos[1]) as { id: string };
    expect((await http('POST', `/api/events/${ev.id}/revert`)).status).toBe(200);
    const back = await http('GET', `/api/tasks/${task.id}`);
    expect(back.body.todos.map((x: { id: string }) => x.id)).toEqual([todos[0], todos[1], todos[2]]);
    expect(back.body.todos[2].after).toEqual([todos[1]]);
  });
});
