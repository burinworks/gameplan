import type { AddressInfo } from 'node:net';
import { serve } from '@hono/node-server';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { describe, expect, it } from 'vitest';
import { registerTools } from '../src/mcp/tools.js';
import { mountMcp } from '../src/mcp/http.js';
import { createAgentToken } from '../src/mcp/tokens.js';
import { createApp } from '../src/server/app.js';
import { setup, YOU } from './helpers.js';

type Res = { isError?: boolean; content: { type: string; text: string }[] };

async function connect(name = 'codex') {
  const s = setup();
  s.store.createProject(YOU, { name: 'Learn Studio', areas: [{ name: 'AI' }], firstMilestone: { name: 'Proto', start: '2026-11-01', due: '2026-12-20' } });
  const msId = (s.db.prepare('SELECT id FROM milestones').get() as { id: string }).id;
  const server = new McpServer({ name: 'gameplan', version: '0.1.0' });
  registerTools(server, { store: s.store, db: s.db, clock: s.clock, actor: () => `ai:${server.server.getClientVersion()?.name ?? 'unknown'}` });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name, version: '1.0.0' });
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
  return { ...s, client, call, msId };
}

describe('mcp search filters', () => {
  it('search without filters is unchanged; with status open + types task returns only open tasks', async () => {
    const { store, call, msId } = await connect();
    store.createTask(YOU, msId, { title: 'Uniform open' });
    store.createTask(YOU, msId, { title: 'Uniform done', status: 'done', todos: [{ title: 'Uniform todo' }] });
    const plain = await call('search', { q: 'uniform' });
    expect(Array.isArray(plain.data)).toBe(true);
    expect(Object.keys(plain.data[0]).sort()).toEqual(['id', 'path', 'project', 'title', 'type']);
    const r = await call('search', { q: 'uniform', status: ['open'], types: ['task'] });
    expect(r.data.total).toBe(1);
    expect(r.data.hits).toEqual([expect.objectContaining({ type: 'task', title: 'Uniform open', status: 'todo' })]);
    const todo = await call('search', { q: 'uniform', types: ['todo'] });
    expect(todo.data.hits[0].task_id).toEqual(expect.any(String));
    expect((await call('search', { q: 'uniform', when: 'nope' })).isError).toBe(true);
  });
});

const PLAN = {
  tasks: [
    { key: 'd', title: 'Design', area: 'AI', start: '2026-11-26', end: '2026-11-28', todos: [{ title: 'sketch' }, { title: 'review' }] },
    { key: 'i', title: 'Implement', start: '2026-11-29', end: '2026-12-05', depends_on: ['d'], todos: [{ title: 'code' }] },
  ],
};

describe('mcp tools', () => {
  it('exposes 33 tools with descriptions', async () => {
    const { client } = await connect();
    const { tools } = await client.listTools();
    expect(tools.length).toBe(33);
    expect(tools.map((t) => t.name)).not.toContain('review_task');
    expect(tools.every((t) => (t.description ?? '').length > 10)).toBe(true);
    expect(tools.find((t) => t.name === 'plan_milestone')!.description).toMatch(/one call/i);
  });

  it('plan_milestone then get_project shows the tasks', async () => {
    const { call, msId } = await connect();
    const r = await call('plan_milestone', { milestone_id: msId, ...PLAN });
    expect(r.isError).toBe(false);
    expect(r.data).toEqual(expect.objectContaining({ todos: 3, dependencies: 1 }));
    const p = await call('get_project', { slug: 'learn-studio', depth: 'tasks' });
    const titles = p.data.milestones[0].tasks.map((t: { title: string }) => t.title);
    expect(titles).toEqual(['Design', 'Implement']);
    expect(JSON.stringify(p.data)).not.toContain('"description"');
    const m = await call('get_project', { slug: 'learn-studio' });
    expect(m.data.milestones[0].tasks).toBeUndefined();
  });

  it('complete_todo records the agent and counts calls', async () => {
    const { call, msId, db, store } = await connect();
    const plan = await call('plan_milestone', { milestone_id: msId, ...PLAN });
    const task = await call('get_task', { id: plan.data.tasks.d });
    expect(task.data.todos.map((t: { state: string }) => t.state)).toEqual(['open', 'open']);
    const done = await call('complete_todo', { id: task.data.todos[0].id });
    expect(done.isError).toBe(false);
    const ev = db.prepare("SELECT actor FROM events WHERE kind = 'todo_done'").get() as { actor: string };
    expect(ev.actor).toBe('ai:codex');
    const client = db.prepare('SELECT calls FROM agent_clients WHERE name = ?').get('codex') as { calls: number };
    expect(client.calls).toBeGreaterThanOrEqual(2);
    expect(store.task(plan.data.tasks.d).status).toBe('doing');
  });

  it('archive is gated by agents_can_archive', async () => {
    const { call, store, msId } = await connect();
    const r = await call('archive', { entity: 'milestone', id: msId });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('agents_can_archive');
    store.setSettings(YOU, { agents_can_archive: true });
    expect((await call('archive', { entity: 'milestone', id: msId })).isError).toBe(false);
  });

  it('reschedule_task needs a reason; update_task refuses dates', async () => {
    const { call, msId } = await connect();
    const t = await call('create_task', { milestone_id: msId, title: 'T', start: '2026-11-26', end: '2026-11-27' });
    const r = await call('reschedule_task', { id: t.data.id, start: '2026-11-27', end: '2026-11-28' });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('reason');
    const ok = await call('reschedule_task', { id: t.data.id, start: '2026-11-27', end: '2026-11-28', reason: 'waiting on review' });
    expect(ok.isError).toBe(false);
    const u = await call('update_task', { id: t.data.id, start: '2026-11-29' });
    expect(u.isError).toBe(true);
    expect(u.text).toContain('reschedule_task');
  });

  it('covers reads and remaining writes', async () => {
    const { call, msId } = await connect();
    expect((await call('list_projects')).data.map((p: { slug: string }) => p.slug)).toEqual(['learn-studio']);
    const t = await call('create_task', { milestone_id: msId, title: 'Today', start: '2026-11-25', end: '2026-11-27', todos: [{ title: 'x' }], links: [{ url: 'projects/learn/spec.md' }] });
    expect((await call('get_today')).data.also_today.map((x: { title: string }) => x.title)).toEqual(['Today']);
    const t2 = await call('create_task', { milestone_id: msId, title: 'Late', start: '2026-11-01', end: '2026-11-10' });
    expect((await call('get_at_risk')).data[0].reasons[0]).toContain('days late');
    expect((await call('add_todos', { task_id: t.data.id, todos: [{ title: 'y' }] })).isError).toBe(false);
    const dep = await call('add_dependency', { from_task_id: t.data.id, task_id: t2.data.id });
    expect(dep.isError).toBe(false);
    expect((await call('add_dependency', { from_task_id: t2.data.id, task_id: t.data.id })).text).toContain('cycle');
    expect((await call('remove_dependency', { id: dep.data.id })).isError).toBe(false);
    const att = await call('attach', { task_id: t.data.id, role: 'deliverable', url: 'https://github.com/o/r/commit/abcdef1234567' });
    expect(att.data.ref).toBe('abcdef1');
    expect((await call('detach', { id: att.data.id })).isError).toBe(false);
    expect((await call('update_task', { id: t.data.id, title: 'Today!', status: 'doing' })).data.title).toBe('Today!');
    const m2 = await call('create_milestone', { project: 'learn-studio', name: 'Beta', start: '2026-12-21', due: '2027-01-10' });
    expect((await call('update_milestone', { id: m2.data.id, status: 'active' })).data.status).toBe('active');
    expect((await call('get_milestone', { id: m2.data.id })).data.name).toBe('Beta');
    expect((await call('configure_project', { slug: 'learn-studio', default_priority: 'p1' })).data.defaultPriority).toBe('p1');
    const np = await call('create_project', { name: 'Agent Made', areas: ['Core'], first_milestone: { name: 'M1', start: '2026-11-01', due: '2027-06-30' } });
    expect(np.data.slug).toBe('agent-made');
    expect((await call('search', { q: 'today' })).data[0].title).toBe('Today!');
    const ups = await call('get_updates', { project: 'learn-studio' });
    expect(ups.data.length).toBeGreaterThan(3);
    expect(ups.data[0]).toEqual(expect.objectContaining({ actor: 'ai:codex' }));
    expect((await call('get_project', { slug: 'nope' })).isError).toBe(true);
    expect((await call('restore', { entity: 'task', id: t.data.id })).isError).toBe(true);
  });

  it('create_project is gated by agents_can_create_projects', async () => {
    const { call, store } = await connect();
    store.setSettings(YOU, { agents_can_create_projects: false });
    const r = await call('create_project', { name: 'Nope' });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('agents_can_create_projects');
  });
});

describe('mcp over http', () => {
  it('serves /mcp with sessions', async () => {
    const s = setup();
    const app = createApp({ store: s.store, db: s.db, clock: s.clock, extend: (a) => mountMcp(a, { store: s.store, db: s.db, clock: s.clock }) });
    const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 0 });
    await new Promise((r) => server.once('listening', r));
    const port = (server.address() as AddressInfo).port;
    try {
      const { id, token } = createAgentToken(s.db, s.clock, 'Claude Code');
      s.db.prepare("INSERT INTO agent_token_names(token_id, name, norm, status, first_seen) VALUES (?, 'claude-code', 'claude-code', 'allowed', '2026-11-26')").run(id);
      const client = new Client({ name: 'claude-code', version: '1.0.0' });
      await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
      const r = (await client.callTool({ name: 'get_today', arguments: {} })) as Res;
      expect(r.isError).not.toBe(true);
      expect(JSON.parse(r.content[0]!.text)).toEqual({ plan: [], pick_up: [], also_today: [], needs_review: [] });
      await client.callTool({ name: 'list_projects', arguments: {} });
      const agents = await (await fetch(`http://127.0.0.1:${port}/api/agents`)).json();
      expect(agents).toEqual([expect.objectContaining({ name: 'claude-code', calls: 2 })]);
      await client.close();
    } finally {
      server.close();
    }
  });
});

describe('mcp server switch', () => {
  it('with mcp_enabled off, /mcp refuses every request with 503 and turning it back on serves again', async () => {
    const s = setup();
    const app = createApp({ store: s.store, db: s.db, clock: s.clock, extend: (a) => mountMcp(a, { store: s.store, db: s.db, clock: s.clock }) });
    const { token } = createAgentToken(s.db, s.clock, 'Claude Code');
    const post = () =>
      app.request('/mcp', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{}' });
    expect((await post()).status).toBe(400);
    s.store.setSettings(YOU, { mcp_enabled: false });
    const off = await post();
    expect(off.status).toBe(503);
    expect(JSON.stringify(await off.json())).toMatch(/turned off/);
    s.store.setSettings(YOU, { mcp_enabled: true });
    expect((await post()).status).toBe(400);
  });
});

describe('mcp work features', () => {
  it('complete_todo on the last to-do returns review; set_resume_note stores the agent', async () => {
    const { call, msId, store } = await connect();
    const t = await call('create_task', { milestone_id: msId, title: 'Draft', todos: [{ title: 'only' }] });
    const td = store.todosOf(t.data.id)[0]!;
    const r = await call('complete_todo', { id: td.id });
    expect(r.data.task.status).toBe('review');
    expect(r.data.note).toMatch(/waiting for the user's review/);
    const u = await call('update_task', { id: t.data.id, status: 'done' });
    expect(u.data.status).toBe('review');
    const n = await call('set_resume_note', { task_id: t.data.id, note: 'Section 2 next' });
    expect(n.isError).toBe(false);
    expect(store.task(t.data.id)).toMatchObject({ resumeNote: 'Section 2 next', resumeBy: 'ai:codex' });
    const today = await call('get_today');
    expect(today.data.needs_review.map((x: { title: string }) => x.title)).toEqual(['Draft']);
  });

  it('capture shows in get_inbox; triage; plan_day; list_templates; create_project from a template', async () => {
    const { call, msId } = await connect();
    const c = await call('capture', { text: 'Ping legal about the logo' });
    const ib = await call('get_inbox');
    expect(ib.data.items).toEqual([expect.objectContaining({ id: c.data.id, text: 'Ping legal about the logo', by: 'ai:codex' })]);
    const tr = await call('triage', { item_id: c.data.id, as: 'task', milestone_id: msId });
    expect(tr.data.created.entity).toBe('task');
    const pd = await call('plan_day', { items: [{ task_id: tr.data.created.id, when: 'after standup' }] });
    expect(pd.isError).toBe(false);
    expect((await call('get_today')).data.plan[0]).toEqual(expect.objectContaining({ title: 'Ping legal about the logo', when: 'after standup' }));
    expect((await call('list_templates')).data.map((t: { id: string }) => t.id)).toEqual(['report', 'launch', 'research']);
    const p = await call('create_project', { name: 'Spring launch', template: 'launch', start_date: '2027-03-01' });
    expect(p.data.milestones).toBe(4);
  });

  it('capture accepts multiline text up to 20000 characters', async () => {
    const { call } = await connect();
    const r = await call('capture', { text: 'one\ntwo' });
    expect((await call('get_inbox')).data.items.find((i: { id: string }) => i.id === r.data.id)).toMatchObject({ text: 'one\ntwo', title: 'one', lines: 2 });
    expect((await call('capture', { text: 'x'.repeat(20000) })).isError).toBe(false);
    expect((await call('capture', { text: 'x'.repeat(20001) })).isError).toBe(true);
  });

  it('triage of a multiline item as task without title fails with a clear message', async () => {
    const { call, msId } = await connect();
    const c = await call('capture', { text: 'a\nb' });
    const r = await call('triage', { item_id: c.data.id, as: 'task', milestone_id: msId });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch('a multiline item needs a title');
    expect((await call('triage', { item_id: c.data.id, as: 'task', milestone_id: msId, title: 'b' })).isError).toBe(false);
  });
});

describe('mcp token', () => {
  it('401 without the bearer token once mcp_token is set; works with it', async () => {
    const s = setup();
    s.store.setSettings(YOU, { mcp_token: 'secret-token-1234567890' });
    s.db.prepare("INSERT INTO agent_clients(name, first_seen, last_seen, calls) VALUES ('chatgpt', '2026-11-01', '2026-11-01', 1)").run();
    const app = createApp({ store: s.store, db: s.db, clock: s.clock, extend: (a) => mountMcp(a, { store: s.store, db: s.db, clock: s.clock }) });
    const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 0 });
    await new Promise((r) => server.once('listening', r));
    const url = new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`);
    try {
      const bare = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{}' });
      expect(bare.status).toBe(401);
      const wrong = new Client({ name: 'x', version: '1' });
      await expect(wrong.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { authorization: 'Bearer nope' } } }))).rejects.toThrow();
      const ok = new Client({ name: 'chatgpt', version: '1' });
      await ok.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { authorization: 'Bearer secret-token-1234567890' } } }));
      const r = (await ok.callTool({ name: 'list_projects', arguments: {} })) as Res;
      expect(r.isError).not.toBe(true);
      await ok.close();
    } finally {
      server.close();
    }
  });
});

describe('per-app blocking', () => {
  const calls = (db: ReturnType<typeof setup>['db'], name: string) =>
    (db.prepare('SELECT calls FROM agent_clients WHERE name = ?').get(name) as { calls: number } | undefined)?.calls ?? 0;

  it('a blocked client gets forbidden and is not counted', async () => {
    const { store, db, call } = await connect('Codex');
    store.setSettings(YOU, { agent_blocklist: ['Codex'] });
    const r = await call('list_projects', {});
    expect(r.isError).toBe(true);
    expect(r.text).toBe('forbidden: This app is blocked in Gameplan settings');
    expect(calls(db, 'Codex')).toBe(0);
  });

  it('a new client is allowed and listed; unblocking lets it back in', async () => {
    const { store, db, call } = await connect('Cursor');
    store.setSettings(YOU, { agent_blocklist: ['Codex'] });
    expect((await call('list_projects', {})).isError).toBe(false);
    expect(calls(db, 'Cursor')).toBe(1);
    store.setSettings(YOU, { agent_blocklist: ['Cursor'] });
    expect((await call('list_projects', {})).isError).toBe(true);
    store.setSettings(YOU, { agent_blocklist: [] });
    expect((await call('list_projects', {})).isError).toBe(false);
    expect(calls(db, 'Cursor')).toBe(2);
  });

  it('list_projects marks the demo; agents can work in it but not add or remove it', async () => {
    const { call, store, db } = await connect();
    store.addDemo(YOU);
    const list = (await call('list_projects')).data as { slug: string; demo?: boolean }[];
    expect(list.find((p) => p.slug === 'launch-a-podcast')?.demo).toBe(true);
    expect(list.find((p) => p.slug === 'learn-studio')?.demo).toBeUndefined();
    const ms = (db.prepare("SELECT id FROM milestones WHERE name = 'Record the pilot'").get() as { id: string }).id;
    const made = await call('create_task', { milestone_id: ms, title: 'Write show notes' });
    expect(made.isError).toBe(false);
    expect(() => store.removeDemo({ actor: 'ai:codex' })).toThrow(/Only you/);
  });
});
