import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { describe, expect, it } from 'vitest';
import { exportJson } from '../src/export.js';
import { brokenMilestones, repairMilestoneDates } from '../src/domain/milestone-dates.js';
import { revert } from '../src/domain/revert.js';
import { importJson } from '../src/import.js';
import { registerTools } from '../src/mcp/tools.js';
import { expectCode, setup, YOU } from './helpers.js';

const TODAY = '2026-11-29';
const OK = { start: '2026-12-01', due: '2026-12-12' };

function world() {
  const s = setup(`${TODAY}T09:00:00Z`);
  s.store.createProject(YOU, { name: 'P' });
  const pid = s.store.project('p').id;
  let n = 0;
  const legacy = (start: string | null, due: string | null, status = 'planned') => {
    const id = `ms_old${n}`;
    s.db
      .prepare('INSERT INTO milestones(id, project_id, name, "start", due, status, ord, created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(id, pid, `Old ${n}`, start, due, status, n++, '2026-11-01T10:00:00Z');
    return id;
  };
  const dates = (id: string) => {
    const m = s.store.milestone(id, { archived: true });
    return [m.start, m.due];
  };
  return { ...s, legacy, dates };
}

describe('a milestone needs a real date range', () => {
  it('rejects missing and zero-length dates on create', () => {
    const { store } = world();
    for (const d of [{}, { start: OK.start }, { due: OK.due }, { start: null, due: null }])
      expectCode(() => store.createMilestone(YOU, 'p', { name: 'A', ...d }), 'invalid', 'needs a start and a due date');
    expectCode(() => store.createMilestone(YOU, 'p', { name: 'A', start: OK.due, due: OK.due }), 'invalid', 'Start must be before the due date');
    expectCode(() => store.createProject(YOU, { name: 'Q', firstMilestone: { name: 'A', due: OK.due } as never }), 'invalid', 'needs a start and a due date');
    expect(store.createMilestone(YOU, 'p', { name: 'A', start: '2026-12-01', due: '2026-12-02' })).toMatchObject({ start: '2026-12-01', due: '2026-12-02' });
  });

  it('rejects clearing or collapsing the dates on update', () => {
    const { store } = world();
    const m = store.createMilestone(YOU, 'p', { name: 'A', ...OK });
    expectCode(() => store.updateMilestone(YOU, m.id, { start: null }), 'invalid', 'needs a start and a due date');
    expectCode(() => store.updateMilestone(YOU, m.id, { due: null }), 'invalid', 'needs a start and a due date');
    expectCode(() => store.updateMilestone(YOU, m.id, { due: OK.start }), 'invalid', 'Start must be before the due date');
    expect(store.milestone(m.id)).toMatchObject(OK);
  });

  it('undo cannot bring back missing dates', () => {
    const { store, legacy, dates } = world();
    const id = legacy(null, null);
    store.updateMilestone(YOU, id, OK);
    const ev = store.db.prepare("SELECT id FROM events WHERE entity_id = ? AND kind = 'updated'").get(id) as { id: string };
    expectCode(() => revert(store, YOU, ev.id), 'invalid', 'needs a start and a due date');
    expect(dates(id)).toEqual([OK.start, OK.due]);
  });

  it('MCP refuses them too', async () => {
    const s = world();
    const server = new McpServer({ name: 'gameplan', version: '0.1.0' });
    registerTools(server, { store: s.store, db: s.db, clock: s.clock, actor: () => 'ai:codex' });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const client = new Client({ name: 'codex', version: '1.0.0' });
    await client.connect(b);
    const fails = async (name: string, args: Record<string, unknown>) => ((await client.callTool({ name, arguments: args })) as { isError?: boolean }).isError === true;
    const m = s.store.createMilestone(YOU, 'p', { name: 'A', ...OK });
    expect(await fails('create_milestone', { project: 'p', name: 'M' })).toBe(true);
    expect(await fails('create_milestone', { project: 'p', name: 'M', due: OK.due })).toBe(true);
    expect(await fails('create_milestone', { project: 'p', name: 'M', start: OK.due, due: OK.due })).toBe(true);
    expect(await fails('update_milestone', { id: m.id, due: null })).toBe(true);
    expect(await fails('plan_milestone', { milestone_id: m.id, start: OK.due, tasks: [{ key: 'a', title: 'A' }] })).toBe(true);
    expect(await fails('create_project', { name: 'Q', first_milestone: { name: 'M', due: OK.due } })).toBe(true);
    expect(await fails('create_milestone', { project: 'p', name: 'M', ...OK })).toBe(false);
  });

  it('every template milestone has a range', () => {
    const { store, db } = world();
    for (const template of ['report', 'launch', 'research'] as const) store.createProject(YOU, { name: template, template });
    expect(brokenMilestones(db)).toBe(0);
  });
});

describe('repairing old milestones', () => {
  it('fills each kind of gap in project order', () => {
    const { db, legacy, dates } = world();
    const sameDay = legacy('2026-11-10', '2026-11-10', 'done');
    const fine = legacy('2026-11-12', '2026-11-15', 'done');
    const noDue = legacy('2026-11-20', null, 'active');
    const noDates = legacy(null, null);
    const next = legacy(null, null);
    expect(repairMilestoneDates(db, TODAY)).toBe(4);
    expect(dates(sameDay)).toEqual(['2026-11-10', '2026-11-11']);
    expect(dates(fine)).toEqual(['2026-11-12', '2026-11-15']);
    expect(dates(noDue)).toEqual(['2026-11-20', '2026-12-13']);
    expect(dates(noDates)).toEqual(['2026-12-14', '2026-12-28']);
    expect(dates(next)).toEqual(['2026-12-29', '2027-01-12']);
    expect(repairMilestoneDates(db, TODAY)).toBe(0);
  });

  it('a due date alone starts after the milestone before it, or two weeks earlier', () => {
    const { db, legacy, dates } = world();
    const first = legacy(null, '2026-12-20');
    const second = legacy(null, '2027-01-20');
    const overlaps = legacy(null, '2027-01-10');
    repairMilestoneDates(db, TODAY);
    expect(dates(first)).toEqual(['2026-12-06', '2026-12-20']);
    expect(dates(second)).toEqual(['2026-12-21', '2027-01-20']);
    expect(dates(overlaps)).toEqual(['2026-12-27', '2027-01-10']);
  });

  it('uses the task dates when there are some', () => {
    const { db, store, legacy, dates } = world();
    const id = legacy(null, null);
    store.createTask(YOU, id, { title: 'a', start: '2026-12-03', end: '2026-12-04' });
    store.createTask(YOU, id, { title: 'b', start: '2026-12-05', end: '2026-12-09' });
    repairMilestoneDates(db, TODAY);
    expect(dates(id)).toEqual(['2026-12-03', '2026-12-09']);
  });

  it('a finished milestone never gets future dates', () => {
    const { db, legacy, dates } = world();
    const noDates = legacy(null, null, 'done');
    const noDue = legacy('2026-11-05', null, 'done');
    repairMilestoneDates(db, TODAY);
    expect(dates(noDates)).toEqual(['2026-10-31', '2026-11-01']);
    expect(dates(noDue)).toEqual(['2026-11-05', '2026-11-06']);
  });

  it('an old export is repaired on import', () => {
    const a = world();
    a.legacy(null, null);
    const b = setup(`${TODAY}T09:00:00Z`);
    importJson(b.db, exportJson(a.db), 'replace', TODAY);
    expect(brokenMilestones(b.db)).toBe(0);
  });
});
