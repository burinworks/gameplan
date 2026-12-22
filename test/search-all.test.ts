import { describe, expect, it } from 'vitest';
import { searchAll } from '../src/domain/search-all.js';
import type { CreateTaskInput } from '../src/domain/store.js';
import type { SearchQuery } from '../src/domain/types.js';
import { expectCode, setup, YOU } from './helpers.js';

const today = '2026-11-26';

function seed() {
  const s = setup();
  const { store, db } = s;
  store.createProject(YOU, { name: 'Alpha', firstMilestone: { name: 'Ship', start: '2026-11-01', due: '2027-06-30' } });
  const ms = (db.prepare('SELECT id FROM milestones').get() as { id: string }).id;
  const task = (input: CreateTaskInput) => store.createTask(YOU, ms, input);
  return { ...s, ms, task };
}

const titles = (r: { hits: { title: string }[] }) => r.hits.map((h) => h.title);

describe('searchAll', () => {
  it('scores exact > prefix > word-start > contains > description-only', () => {
    const { db, task } = seed();
    for (const title of ['Prerelease', 'Docs', 'Signed release', 'Release notes', 'Release']) task({ title, description: title === 'Docs' ? 'release day' : null });
    expect(titles(searchAll(db, { q: 'release', types: ['task'] }, today, 'mon'))).toEqual(['Release', 'Release notes', 'Signed release', 'Prerelease', 'Docs']);
  });

  it.each([
    ['open', ['todo', 'doing']],
    ['review', ['review']],
    ['done', ['done', 'cancelled']],
  ] as const)('task status %s matches %j', (f, statuses) => {
    const { db, task } = seed();
    for (const st of ['todo', 'doing', 'review', 'done', 'cancelled'] as const) task({ title: `Job ${st}`, status: st });
    const r = searchAll(db, { q: 'job', status: [f] }, today, 'mon');
    expect(r.hits.map((h) => h.status).sort()).toEqual([...statuses].sort());
  });

  it('to-do, milestone, project and inbox statuses map to open and done', () => {
    const { store, db, task, ms } = seed();
    const t = task({ title: 'Holder', todos: [{ title: 'Zeta one' }, { title: 'Zeta two' }] });
    store.setTodoDone(YOU, store.todosOf(t.id)[0]!.id, true);
    store.createMilestone(YOU, 'alpha', { name: 'Zeta done', status: 'done', start: '2026-11-01', due: '2027-06-30' });
    store.updateMilestone(YOU, ms, { name: 'Zeta ship' });
    store.createProject(YOU, { name: 'Zeta dropped', firstMilestone: { name: 'x', start: '2026-11-01', due: '2027-06-30' } });
    store.configureProject(YOU, 'zeta-dropped', { status: 'dropped' });
    const open = store.capture(YOU, 'Zeta open note');
    const done = store.capture(YOU, 'Zeta triaged note');
    store.triageInbox(YOU, done.id, { as: 'todo', taskId: t.id });
    const pick = (status: 'open' | 'done') => titles(searchAll(db, { q: 'zeta', status: [status] }, today, 'mon')).sort();
    expect(pick('open')).toEqual(['Zeta open note', 'Zeta ship', 'Zeta triaged note', 'Zeta two'].sort());
    expect(pick('done')).toEqual(['Zeta done', 'Zeta dropped', 'Zeta one', 'Zeta triaged note'].sort());
    expect(open.id).toBeTruthy();
  });

  it('to-dos and links inherit priority and done-by from their task', () => {
    const { store, db, task } = seed();
    const hi = task({ title: 'Hi', priority: 'p1', executor: 'ai', todos: [{ title: 'Kilo hi' }] });
    task({ title: 'Lo', priority: 'p3', executor: 'manual', todos: [{ title: 'Kilo lo' }] });
    store.attach(YOU, hi.id, { role: 'context', url: 'https://example.com/kilo', title: 'Kilo link' });
    expect(titles(searchAll(db, { q: 'kilo', priority: ['p1'] }, today, 'mon')).sort()).toEqual(['Kilo hi', 'Kilo link']);
    expect(titles(searchAll(db, { q: 'kilo', doneBy: ['ai'] }, today, 'mon')).sort()).toEqual(['Kilo hi', 'Kilo link']);
  });

  it('projects and inbox drop out when priority, done-by or dates are set', () => {
    const { store, db, task } = seed();
    store.createProject(YOU, { name: 'Lima', firstMilestone: { name: 'x', start: '2026-11-01', due: '2027-06-30' } });
    store.capture(YOU, 'Lima idea');
    task({ title: 'Lima task', start: today, end: today });
    expect(titles(searchAll(db, { q: 'lima' }, today, 'mon')).sort()).toEqual(['Lima', 'Lima idea', 'Lima task']);
    const filters: Partial<SearchQuery>[] = [{ priority: ['p2'] }, { doneBy: ['manual'] }, { when: 'week' }];
    for (const f of filters)
      expect(titles(searchAll(db, { q: 'lima', ...f }, today, 'mon'))).toEqual(['Lima task']);
  });

  it('when=overdue excludes done; week respects week_start; range overlaps at both edges', () => {
    const { db, task } = seed();
    task({ title: 'Mike late', start: '2026-11-20', end: '2026-11-24' });
    task({ title: 'Mike late done', start: '2026-11-20', end: '2026-11-24', status: 'done' });
    task({ title: 'Mike sunday', start: '2026-11-29', end: '2026-11-29' });
    task({ title: 'Mike monday', start: '2026-11-30', end: '2026-11-30' });
    task({ title: 'Mike far', start: '2026-12-20', end: '2026-12-22' });
    expect(titles(searchAll(db, { q: 'mike', when: 'overdue' }, today, 'mon'))).toEqual(['Mike late']);
    expect(titles(searchAll(db, { q: 'mike', when: 'week' }, today, 'mon'))).toEqual(['Mike sunday']);
    expect(titles(searchAll(db, { q: 'mike', when: 'week' }, today, 'sun'))).toEqual([]);
    expect(titles(searchAll(db, { q: 'mike', when: '2weeks' }, today, 'mon')).sort()).toEqual(['Mike monday', 'Mike sunday']);
    expect(titles(searchAll(db, { q: 'mike', when: { from: '2026-11-24', to: '2026-11-29' } }, today, 'mon')).sort()).toEqual(['Mike late', 'Mike late done', 'Mike sunday']);
    expect(titles(searchAll(db, { q: 'mike', when: { from: '2026-12-22', to: '2026-12-30' } }, today, 'mon'))).toEqual(['Mike far']);
    task({ title: 'Mike friday', start: '2026-11-27', end: '2026-11-27' });
    expect(titles(searchAll(db, { q: 'mike', when: 'week' }, today, 'sat'))).toEqual(['Mike friday']);
  });

  it('archived projects: hidden, counted in archivedCount, shown with includeArchived', () => {
    const { store, db, task } = seed();
    task({ title: 'Nova live' });
    store.createProject(YOU, { name: 'Old', firstMilestone: { name: 'Past', start: '2026-11-01', due: '2027-06-30' } });
    const oldMs = (db.prepare("SELECT m.id FROM milestones m JOIN projects p ON p.id = m.project_id WHERE p.slug = 'old'").get() as { id: string }).id;
    store.createTask(YOU, oldMs, { title: 'Nova old' });
    store.archive(YOU, 'project', (db.prepare("SELECT id FROM projects WHERE slug = 'old'").get() as { id: string }).id);
    const off = searchAll(db, { q: 'nova' }, today, 'mon');
    expect(titles(off)).toEqual(['Nova live']);
    expect(off.archivedCount).toBe(1);
    const on = searchAll(db, { q: 'nova', includeArchived: true }, today, 'mon');
    expect(titles(on)).toEqual(['Nova live', 'Nova old']);
    expect(on.hits[1]!.archived).toBe(true);
  });

  it('soft-deleted rows never match, even with includeArchived', () => {
    const { store, db, task } = seed();
    const t = task({ title: 'Oscar gone' });
    store.archive(YOU, 'task', t.id);
    expect(searchAll(db, { q: 'oscar', includeArchived: true }, today, 'mon').total).toBe(0);
  });

  it('counts ignore types; total follows types', () => {
    const { store, db, task } = seed();
    const t = task({ title: 'Papa', todos: [{ title: 'Papa todo' }] });
    store.attach(YOU, t.id, { role: 'context', url: 'https://example.com/papa' });
    store.capture(YOU, 'Papa note');
    const r = searchAll(db, { q: 'papa', types: ['todo'] }, today, 'mon');
    expect(r.counts.all).toBe(r.counts.task + r.counts.todo + r.counts.milestone + r.counts.project + r.counts.attachment + r.counts.inbox);
    expect(r.counts).toMatchObject({ task: 1, todo: 1, attachment: 1, inbox: 1, all: 4 });
    expect(r.total).toBe(r.counts.todo);
    expect(titles(r)).toEqual(['Papa todo']);
  });

  it.each(['due', 'start', 'updated', 'priority', 'name'] as const)('sort %s, nulls last', (sort) => {
    const { db, task } = seed();
    const b = task({ title: 'Quebec b', start: '2026-11-27', end: '2026-12-05', priority: 'p3' });
    const a = task({ title: 'Quebec a', start: '2026-11-28', end: '2026-12-01', priority: 'p1' });
    const c = task({ title: 'Quebec c', start: null, end: null });
    const touch = db.prepare('UPDATE tasks SET updated_at = ? WHERE id = ?');
    touch.run('2026-11-28T00:00:00Z', b.id);
    touch.run('2026-11-27T00:00:00Z', a.id);
    touch.run('2026-11-26T00:00:00Z', c.id);
    const want: Record<typeof sort, string[]> = {
      due: ['Quebec a', 'Quebec b', 'Quebec c'],
      start: ['Quebec b', 'Quebec a', 'Quebec c'],
      updated: ['Quebec b', 'Quebec a', 'Quebec c'],
      priority: ['Quebec a', 'Quebec c', 'Quebec b'],
      name: ['Quebec a', 'Quebec b', 'Quebec c'],
    };
    expect(titles(searchAll(db, { q: 'quebec', sort }, today, 'mon'))).toEqual(want[sort]);
  });

  it('groupByType partitions in type rank order, keeping the sort inside each part', () => {
    const { store, db, task } = seed();
    store.capture(YOU, 'Romeo a');
    task({ title: 'Romeo z', todos: [{ title: 'Romeo b' }] });
    task({ title: 'Romeo y' });
    const r = searchAll(db, { q: 'romeo', sort: 'name', groupByType: true }, today, 'mon');
    expect(r.hits.map((h) => [h.type, h.title])).toEqual([
      ['task', 'Romeo y'],
      ['task', 'Romeo z'],
      ['todo', 'Romeo b'],
      ['inbox', 'Romeo a'],
    ]);
  });

  it('limit/offset page through; limit > 200 throws invalid', () => {
    const { db, task } = seed();
    for (let i = 0; i < 5; i++) task({ title: `Sierra ${i}` });
    const all = titles(searchAll(db, { q: 'sierra' }, today, 'mon'));
    expect(titles(searchAll(db, { q: 'sierra', limit: 2, offset: 2 }, today, 'mon'))).toEqual(all.slice(2, 4));
    expect(searchAll(db, { q: 'sierra', limit: 2 }, today, 'mon').total).toBe(5);
    expectCode(() => searchAll(db, { q: 'sierra', limit: 201 }, today, 'mon'), 'invalid', 'limit');
  });

  it('literal % and _ and quotes; 300-char query returns []', () => {
    const { db, task } = seed();
    task({ title: 'Hit 50% of tests' });
    task({ title: 'Hit 500 of tests' });
    task({ title: 'snake_case "quoted"' });
    task({ title: 'snakeXcase' });
    expect(titles(searchAll(db, { q: '50%' }, today, 'mon'))).toEqual(['Hit 50% of tests']);
    expect(titles(searchAll(db, { q: 'snake_' }, today, 'mon'))).toEqual(['snake_case "quoted"']);
    expect(titles(searchAll(db, { q: '"quoted"' }, today, 'mon'))).toEqual(['snake_case "quoted"']);
    expect(searchAll(db, { q: 'x'.repeat(300) }, today, 'mon').hits).toEqual([]);
    expect(searchAll(db, { q: '   ' }, today, 'mon').total).toBe(0);
  });

  it('Hebrew titles match', () => {
    const { db, task } = seed();
    task({ title: 'שחרור גרסה' });
    expect(titles(searchAll(db, { q: 'גרסה' }, today, 'mon'))).toEqual(['שחרור גרסה']);
  });

  it('5k tasks under 100ms', () => {
    const { db, ms } = seed();
    const ins = db.prepare("INSERT INTO tasks (id, milestone_id, title, ord, created_at, updated_at) VALUES (?, ?, ?, ?, '2026-11-26', '2026-11-26')");
    db.exec('BEGIN');
    for (let i = 0; i < 5000; i++) ins.run(`t${i}`, ms, `Task number ${i}`, i);
    db.exec('COMMIT');
    searchAll(db, { q: 'task' }, today, 'mon');
    const t0 = performance.now();
    const r = searchAll(db, { q: 'task' }, today, 'mon');
    expect(performance.now() - t0).toBeLessThan(100);
    expect(r.total).toBe(5000);
  });

  it('demo hit is flagged', () => {
    const s = setup('2026-12-09T09:00:00Z');
    s.store.createProject(YOU, { name: 'Podcast notes' });
    s.store.addDemo(YOU);
    const hits = searchAll(s.db, { q: 'podcast' }, '2026-12-09', 'mon').hits;
    expect(hits.filter((h) => h.type === 'project').map((h) => [h.project, h.demo ?? false])).toEqual(expect.arrayContaining([['launch-a-podcast', true], ['podcast-notes', false]]));
    expect(hits.find((h) => h.type === 'inbox')?.demo).toBe(true);
    expect(hits.filter((h) => h.type === 'task').every((h) => h.demo === undefined)).toBe(true);
  });
});
