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
    store.createProject(YOU, { name: 'P', firstMilestone: { name: 'M', start: '2026-11-01', due: '2026-12-20' } });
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

describe('mcp sessions and the block list', () => {
  it('a session ends when its token is revoked or it sits idle for six hours', async () => {
    const { sessionEnd, SESSION_IDLE_MS } = await import('../src/mcp/gate.js');
    const { db, clock } = setup();
    const { id } = createAgentToken(db, clock, 'Codex');
    const now = 10 * SESSION_IDLE_MS;
    expect(sessionEnd(db, { tokenId: id, lastUsed: now - 1000 }, now)).toBeNull();
    expect(sessionEnd(db, { tokenId: id, lastUsed: now - SESSION_IDLE_MS - 1 }, now)).toBe('idle');
    setRevoked(db, clock, id, true);
    expect(sessionEnd(db, { tokenId: id, lastUsed: now }, now)).toBe('revoked');
    expect(sessionEnd(db, { tokenId: 'gone', lastUsed: now }, now)).toBe('revoked');
  });

  it('the block list refuses an allowed app at the same gate', async () => {
    const { appRefusal, sessionRefusal } = await import('../src/mcp/gate.js');
    const { askName, decide } = await import('../src/mcp/tokens.js');
    const { db, clock, store } = setup();
    const { id } = createAgentToken(db, clock, 'Codex');
    askName(db, clock, id, 'Codex');
    expect(sessionRefusal(db, { tokenId: id, name: 'Codex' }, id)).toBe('waiting');
    decide(db, clock, id, 'codex', 'allowed');
    expect(sessionRefusal(db, { tokenId: id, name: 'Codex' }, id)).toBeNull();
    expect(sessionRefusal(db, { tokenId: id, name: 'Codex' }, 'other')).toBe('wrong_token');
    store.setSettings(YOU, { agent_blocklist: ['codex'] });
    expect(appRefusal(db, 'allowed', 'Codex')).toBe('blocked');
    expect(sessionRefusal(db, { tokenId: id, name: 'Codex' }, id)).toBe('blocked');
  });
});
