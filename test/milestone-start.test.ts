import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { describe, expect, it } from 'vitest';
import { openDb } from '../src/db/open.js';
import { projectTree, timeline } from '../src/domain/queries.js';
import { registerTools } from '../src/mcp/tools.js';
import { expectCode, setup, YOU } from './helpers.js';

const TODAY_NOW = '2026-11-29T09:00:00Z';

function world() {
  const s = setup(TODAY_NOW);
  s.store.createProject(YOU, { name: 'P' });
  return s;
}

describe('milestone start', () => {
  it('stores start and rejects start after due', () => {
    const { store } = world();
    const m = store.createMilestone(YOU, 'p', { name: 'A', start: '2026-12-01', due: '2026-12-12' });
    expect(m.start).toBe('2026-12-01');
    expectCode(() => store.createMilestone(YOU, 'p', { name: 'B', start: '2026-12-20', due: '2026-12-12' }), 'invalid', 'Start must be on or before the due date');
    expectCode(() => store.updateMilestone(YOU, m.id, { start: '2026-12-20' }), 'invalid', 'Start must be on or before the due date');
    expectCode(() => store.updateMilestone(YOU, m.id, { due: '2026-11-30' }), 'invalid', 'Start must be on or before the due date');
    expectCode(() => store.updateMilestone(YOU, m.id, { start: 'nope' }), 'invalid');
    expect(store.updateMilestone(YOU, m.id, { start: null }).start).toBeNull();
  });

  it('a task without dates starts at max(milestone start, today)', () => {
    const { store } = world();
    const future = store.createMilestone(YOU, 'p', { name: 'F', start: '2026-12-01' });
    const past = store.createMilestone(YOU, 'p', { name: 'Pa', start: '2026-11-20' });
    expect(store.createTask(YOU, future.id, { title: 'x' })).toMatchObject({ start: '2026-12-01', end: '2026-12-01' });
    expect(store.createTask(YOU, past.id, { title: 'y' })).toMatchObject({ start: '2026-11-29', end: '2026-11-29' });
  });

  it('leaves a task alone when end is given, or the milestone has no start', () => {
    const { store } = world();
    const m = store.createMilestone(YOU, 'p', { name: 'F', start: '2026-12-01' });
    const none = store.createMilestone(YOU, 'p', { name: 'N' });
    expect(() => store.createTask(YOU, m.id, { title: 'only end', end: '2026-12-05' })).toThrow(/start and end must be given together/);
    expect(store.createTask(YOU, m.id, { title: 'both', start: '2026-12-02', end: '2026-12-05' }).start).toBe('2026-12-02');
    expect(store.createTask(YOU, none.id, { title: 'z' })).toMatchObject({ start: null, end: null });
  });

  it('counts finished tasks, ignoring cancelled', () => {
    const { store, db } = world();
    const m = store.createMilestone(YOU, 'p', { name: 'M', start: '2026-12-01', due: '2026-12-12' });
    const mk = (title: string, status?: 'done' | 'cancelled') => store.createTask(YOU, m.id, { title, status });
    mk('a', 'done');
    mk('b', 'done');
    mk('c', 'cancelled');
    mk('d');
    const tree = projectTree(db, 'p', '2026-11-29');
    expect(tree.milestones[0]).toMatchObject({ tasksDone: 2, tasksTotal: 3, taskPct: 67, span: { start: '2026-12-01', end: '2026-12-12' } });
    const tl = timeline(db, '2026-11-29', '2026-11-20', '2027-01-10');
    expect(tl[0]!.milestones[0]).toMatchObject({ milestoneStart: '2026-12-01', taskPct: 67 });
  });

  it('an empty milestone has taskPct 0', () => {
    const { store, db } = world();
    store.createMilestone(YOU, 'p', { name: 'M', due: '2026-12-12' });
    expect(projectTree(db, 'p', '2026-11-29').milestones[0]).toMatchObject({ tasksTotal: 0, taskPct: 0 });
  });

  it('MCP update_milestone, create_milestone and plan_milestone take start', async () => {
    const s = world();
    const server = new McpServer({ name: 'gameplan', version: '0.1.0' });
    registerTools(server, { store: s.store, db: s.db, clock: s.clock, actor: () => 'ai:codex' });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const client = new Client({ name: 'codex', version: '1.0.0' });
    await client.connect(b);
    const call = async (name: string, args: Record<string, unknown>) => {
      const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
      const text = r.content[0]!.text;
      return { isError: r.isError === true, text, data: r.isError ? null : JSON.parse(text) };
    };
    const c = await call('create_milestone', { project: 'p', name: 'M', start: '2026-12-01', due: '2026-12-12' });
    expect(c.data.start).toBe('2026-12-01');
    const u = await call('update_milestone', { id: c.data.id, start: '2026-12-03' });
    expect(u.data.start).toBe('2026-12-03');
    const bad = await call('update_milestone', { id: c.data.id, start: '2026-12-30' });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain('Start must be on or before the due date');
    const p = await call('plan_milestone', { milestone_id: c.data.id, start: '2026-12-05', tasks: [{ key: 'a', title: 'A' }] });
    expect(p.isError).toBe(false);
    expect(s.store.milestone(c.data.id).start).toBe('2026-12-05');
    expect(s.store.task(p.data.tasks.a)).toMatchObject({ start: '2026-12-05', end: '2026-12-05' });
  });

  it('migration 004 upgrades a v3 database with start null', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'gp-m4-')), 'g.db');
    const db3 = new DatabaseSync(path);
    db3.exec('PRAGMA foreign_keys = ON');
    for (const f of ['001_init', '002_work', '003_colours_log']) {
      const sql = readFileSync(new URL(`../migrations/${f}.sql`, import.meta.url), 'utf8');
      if (sql.startsWith('-- gameplan: foreign_keys=off')) db3.exec('PRAGMA foreign_keys = OFF');
      db3.exec(sql);
      db3.exec('PRAGMA foreign_keys = ON');
    }
    db3.exec('PRAGMA user_version = 3');
    db3.exec(`INSERT INTO projects(id, slug, name, created_at) VALUES ('prj_1','p','P','2026-11-01');
      INSERT INTO milestones(id, project_id, name, due, color, created_at) VALUES ('ms_1','prj_1','M','2026-12-01','#6E7CF5','2026-11-01');`);
    db3.close();
    const db = openDb(path);
    expect((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(10);
    expect(db.prepare('SELECT "start", due FROM milestones').get()).toEqual({ start: null, due: '2026-12-01' });
  });
});
