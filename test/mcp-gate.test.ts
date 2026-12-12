import { describe, expect, it } from 'vitest';
import { authorize, nameRefusal, REFUSALS } from '../src/mcp/gate.js';
import { createAgentToken, nameLifecycle, setRevoked } from '../src/mcp/tokens.js';
import { createApp } from '../src/server/app.js';
import { setup, YOU } from './helpers.js';

describe('mcp gate', () => {
  it('answers ok for a live token and names why it refuses otherwise', () => {
    const { db, clock, store } = setup();
    const { id, token } = createAgentToken(db, clock, 'Codex');
    expect(authorize(db, clock, `Bearer ${token}`)).toEqual({ kind: 'ok', tokenId: id });
    expect(authorize(db, clock, undefined)).toEqual({ kind: 'refused', why: 'unauthorized' });
    expect(authorize(db, clock, 'Bearer nope')).toEqual({ kind: 'refused', why: 'unauthorized' });
    setRevoked(db, clock, id, true);
    expect(authorize(db, clock, `Bearer ${token}`)).toEqual({ kind: 'refused', why: 'unauthorized' });
    setRevoked(db, clock, id, false);
    store.setSettings(YOU, { mcp_enabled: false });
    expect(authorize(db, clock, `Bearer ${token}`)).toEqual({ kind: 'refused', why: 'disabled' });
  });

  it('every refusal has a status and a message that says what to do', () => {
    for (const r of Object.values(REFUSALS)) {
      expect(r.status).toBeGreaterThanOrEqual(400);
      expect(r.message.length).toBeGreaterThan(10);
    }
  });

  it('an app is let in only once it is allowed', () => {
    expect(nameRefusal('allowed')).toBeNull();
    expect(nameRefusal('denied')).toBe('blocked');
    expect(nameRefusal('pending')).toBe('waiting');
    expect(nameRefusal('unknown')).toBe('waiting');
  });

  it('an app never goes back to pending once decided', () => {
    expect(nameLifecycle.allowed('unknown')).toEqual(['ask']);
    expect(nameLifecycle.allowed('pending')).toEqual(['allow', 'deny']);
    expect(nameLifecycle.allowed('allowed')).toEqual(['deny']);
    expect(nameLifecycle.allowed('denied')).toEqual(['allow']);
  });
});

describe('PATCH /api/todos/:id', () => {
  it('applies done and after together or not at all', async () => {
    const { store, db, clock } = setup();
    store.createProject(YOU, { name: 'P', firstMilestone: { name: 'M', due: '2026-12-20' } });
    const ms = (db.prepare('SELECT id FROM milestones').get() as { id: string }).id;
    const task = store.createTask(YOU, ms, { title: 'T', todos: [{ title: 'a' }, { title: 'b' }] });
    const [a] = store.todosOf(task.id);
    const app = createApp({ store, db, clock });
    const res = await app.request(`/api/todos/${a!.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ done: true, after: ['nope'] }) });
    expect(res.status).toBe(400);
    expect(store.todo(a!.id).done).toBe(false);
    expect(store.task(task.id).status).toBe('todo');
  });
});
