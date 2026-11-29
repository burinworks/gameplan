import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db/open.js';
import { todoStates } from '../src/domain/derive.js';
import { planMilestone } from '../src/domain/plan.js';
import { projectTree } from '../src/domain/queries.js';
import { registerTools } from '../src/mcp/tools.js';
import { createApp } from '../src/server/app.js';
import { setup, YOU } from './helpers.js';

function seeded() {
  const s = setup();
  s.store.createProject(YOU, { name: 'P', firstMilestone: { name: 'M', due: '2026-12-20' } });
  const msId = (s.db.prepare('SELECT id FROM milestones').get() as { id: string }).id;
  const task = s.store.createTask(YOU, msId, { title: 'T' });
  return { ...s, msId, taskId: task.id };
}

describe('to-dos are free-order by default', () => {
  it('to-dos added without `after` wait for nothing, in one call or one at a time', () => {
    const { store, taskId } = seeded();
    store.addTodos(YOU, taskId, [{ title: 'a' }, { title: 'b' }, { title: 'c' }]);
    store.addTodos(YOU, taskId, [{ title: 'd' }]);
    expect(store.todosOf(taskId).map((t) => [t.title, t.after])).toEqual([
      ['a', []],
      ['b', []],
      ['c', []],
      ['d', []],
    ]);
  });

  it('every open to-do without dependencies is `open` — none is locked, none is singled out by its position', () => {
    const { store, taskId } = seeded();
    store.addTodos(YOU, taskId, [{ title: 'a' }, { title: 'b' }, { title: 'c' }]);
    const states = todoStates(store.todosOf(taskId));
    expect(Object.values(states)).toEqual(['open', 'open', 'open']);
  });

  it('any to-do can be ticked in any order', () => {
    const { store, taskId } = seeded();
    const [, , c] = store.addTodos(YOU, taskId, [{ title: 'a' }, { title: 'b' }, { title: 'c' }]);
    store.setTodoDone(YOU, c!.id, true);
    const states = todoStates(store.todosOf(taskId));
    expect(states[c!.id]).toBe('done');
    expect(Object.values(states).filter((s) => s === 'open')).toHaveLength(2);
  });

  it('only explicit dependencies lock: locked while one is open, `next` once all are done', () => {
    const { store, taskId } = seeded();
    const [a, b, c] = store.addTodos(YOU, taskId, [{ title: 'a' }, { title: 'b', after: [0] }, { title: 'c' }]);
    let s = todoStates(store.todosOf(taskId));
    expect([s[a!.id], s[b!.id], s[c!.id]]).toEqual(['open', 'locked', 'open']);
    store.setTodoDone(YOU, a!.id, true);
    s = todoStates(store.todosOf(taskId));
    expect([s[a!.id], s[b!.id], s[c!.id]]).toEqual(['done', 'next', 'open']);
  });

  it('task creation, templates and plan_milestone add no implicit chains', () => {
    const { store, msId } = seeded();
    const t = store.createTask(YOU, msId, { title: 'With', todos: [{ title: 'x' }, { title: 'y' }] });
    expect(store.todosOf(t.id).map((x) => x.after)).toEqual([[], []]);
    const r = planMilestone(store, YOU, msId, { tasks: [{ key: 'k', title: 'Planned', todos: [{ title: 'p' }, { title: 'q' }, { title: 'r', after: [0] }] }] });
    const planned = store.todosOf(r.tasks.k!);
    expect(planned.map((x) => x.after)).toEqual([[], [], [planned[0]!.id]]);
    store.createProject(YOU, { name: 'Tpl', template: 'report' });
    const chained = store.db.prepare("SELECT count(*) AS n FROM todos WHERE after_json <> '[]'").get() as { n: number };
    expect(chained.n).toBe(1); // only the explicit one above
  });

  it('the project tree reports open, not locked, for undepended to-dos', () => {
    const { store, db, taskId } = seeded();
    store.addTodos(YOU, taskId, [{ title: 'a' }, { title: 'b' }]);
    const tree = projectTree(db, 'p', store.today());
    const todos = tree.milestones[0]!.tasks[0]!.todos;
    expect(todos.map((t) => t.state)).toEqual(['open', 'open']);
  });

  it('HTTP POST /api/tasks/:id/todos adds independent to-dos', async () => {
    const s = seeded();
    const app = createApp({ store: s.store, db: s.db, clock: s.clock });
    const res = await app.request(`/api/tasks/${s.taskId}/todos`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify([{ title: 'a' }, { title: 'b' }]) });
    expect(res.status).toBe(201);
    expect(s.store.todosOf(s.taskId).map((t) => t.after)).toEqual([[], []]);
  });

  it('MCP add_todos and plan_milestone add independent to-dos', async () => {
    const s = seeded();
    const server = new McpServer({ name: 'gameplan', version: '0.1.0' });
    registerTools(server, { store: s.store, db: s.db, clock: s.clock, actor: () => 'ai:test' });
    const [x, y] = InMemoryTransport.createLinkedPair();
    await server.connect(x);
    const client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(y);
    const r1 = (await client.callTool({ name: 'add_todos', arguments: { task_id: s.taskId, todos: [{ title: 'a' }, { title: 'b' }] } })) as { isError?: boolean };
    expect(r1.isError).not.toBe(true);
    expect(s.store.todosOf(s.taskId).map((t) => t.after)).toEqual([[], []]);
    const r2 = (await client.callTool({ name: 'plan_milestone', arguments: { milestone_id: s.msId, tasks: [{ key: 'k', title: 'K', todos: [{ title: 'p' }, { title: 'q' }] }] } })) as {
      isError?: boolean;
      content: { text: string }[];
    };
    expect(r2.isError).not.toBe(true);
    const kId = (s.db.prepare("SELECT id FROM tasks WHERE title = 'K'").get() as { id: string }).id;
    expect(s.store.todosOf(kId).map((t) => t.after)).toEqual([[], []]);
    const { tools } = await client.listTools();
    const addTodos = JSON.stringify(tools.find((t) => t.name === 'add_todos')!.inputSchema);
    expect(addTodos).not.toMatch(/default: the previous one/);
  });
});

describe('migration 006 drops the implicit to-do chains', () => {
  it('clears `after` that only points at the to-do right before it, keeps real dependencies', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'gp-m6-')), 'g.db');
    const db = new DatabaseSync(path);
    const dir = new URL('../migrations/', import.meta.url);
    for (const f of readdirSync(dir).filter((f) => /^00[1-5]_/.test(f)).sort()) {
      db.exec('BEGIN');
      db.exec(readFileSync(new URL(f, dir), 'utf8'));
      db.exec('COMMIT');
    }
    db.exec('PRAGMA user_version = 5');
    db.exec(`INSERT INTO projects(id, slug, name, created_at) VALUES ('prj_1','p','P','2026-11-01');
      INSERT INTO milestones(id, project_id, name, created_at) VALUES ('ms_1','prj_1','M','2026-11-01');
      INSERT INTO tasks(id, milestone_id, title, created_at, updated_at) VALUES ('tk_1','ms_1','T','2026-11-01','2026-11-01');
      INSERT INTO todos(id, task_id, title, ord, after_json) VALUES
        ('td_1','tk_1','a',0,'[]'),
        ('td_2','tk_1','b',1,'["td_1"]'),
        ('td_3','tk_1','c',2,'["td_2"]'),
        ('td_4','tk_1','d',3,'["td_1"]'),
        ('td_5','tk_1','e',4,'["td_4","td_2"]');`);
    db.close();
    const out = openDb(path);
    const rows = out.prepare('SELECT id, after_json FROM todos ORDER BY id').all() as { id: string; after_json: string }[];
    expect(rows.map((r) => [r.id, JSON.parse(r.after_json)])).toEqual([
      ['td_1', []],
      ['td_2', []],
      ['td_3', []],
      ['td_4', ['td_1']],
      ['td_5', ['td_4', 'td_2']],
    ]);
    out.close();
  });
});
