import type { AddressInfo } from 'node:net';
import { serve } from '@hono/node-server';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterEach, describe, expect, it } from 'vitest';
import { ensureMcpToken } from '../src/mcp/connect.js';
import { createAgentToken, decide, deleteAgentToken, legacyState, listAgentTokens, normalizeName, setRevoked } from '../src/mcp/tokens.js';
import { getSettings } from '../src/domain/settings.js';
import { mountMcp } from '../src/mcp/http.js';
import { createApp } from '../src/server/app.js';
import { setup, YOU } from './helpers.js';

type Res = { isError?: boolean; content: { type: string; text: string }[] };

const stops: (() => void)[] = [];
afterEach(() => {
  while (stops.length) stops.pop()!();
});

async function engine(opts: { legacy?: string; renotifyMs?: number } = {}) {
  const s = setup();
  if (opts.legacy) s.store.setSettings(YOU, { mcp_token: opts.legacy });
  const asked: { key: string; title: string; path: string; sound?: boolean }[] = [];
  const app = createApp({
    store: s.store,
    db: s.db,
    clock: s.clock,
    extend: (a) => mountMcp(a, { store: s.store, db: s.db, clock: s.clock, approvalWaitMs: 400, approvalRenotifyMs: opts.renotifyMs, onApproval: (n) => asked.push(n) }),
  });
  const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 0 });
  await new Promise((r) => server.once('listening', r));
  stops.push(() => server.close());
  const url = new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`);
  const open = async (name: string, token: string) => {
    const c = new Client({ name, version: '1' });
    await c.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
    stops.push(() => void c.close());
    return c;
  };
  const list = async (c: Client) => ((await c.callTool({ name: 'list_projects', arguments: {} })) as Res).isError !== true;
  const pendingNorm = (id: string) => listAgentTokens(s.db).find((t) => t.id === id)!.names.find((n) => n.status === 'pending')?.norm;
  const approveSoon = (id: string, status: 'allowed' | 'denied' = 'allowed') => {
    const t = setInterval(() => {
      const norm = pendingNorm(id);
      if (!norm) return;
      clearInterval(t);
      decide(s.db, s.clock, id, norm, status);
    }, 20);
    stops.push(() => clearInterval(t));
  };
  return { ...s, url, asked, open, list, approveSoon };
}

describe('agent tokens', () => {
  it('normalizeName folds case, width, spacing and invisible characters', () => {
    expect(normalizeName('  Claude   Code ')).toBe('claude code');
    expect(normalizeName('ＣＯＤＥＸ')).toBe('codex');
    expect(normalizeName('Cur​sor')).toBe('cursor');
  });

  it('a token is stored only as a hash and listed by its label', () => {
    const { db, clock } = setup();
    const { id, token } = createAgentToken(db, clock, 'Codex');
    expect(token.length).toBeGreaterThanOrEqual(40);
    expect(JSON.stringify(db.prepare('SELECT * FROM agent_tokens').all())).not.toContain(token);
    expect(listAgentTokens(db)).toEqual([expect.objectContaining({ id, label: 'Codex', legacy: false, revokedAt: null, names: [] })]);
  });

  it('first use waits for approval; then the same app in any capitalisation goes straight in', async () => {
    const e = await engine();
    const { id, token } = createAgentToken(e.db, e.clock, 'Codex');
    e.approveSoon(id);
    const c = await e.open('Codex', token);
    expect(await e.list(c)).toBe(true);
    expect(e.asked).toEqual([expect.objectContaining({ path: '/settings/general' })]);
    expect(e.asked[0]!.title).toContain('Codex');
    const again = await e.open('CODEX', token);
    expect(await e.list(again)).toBe(true);
    expect(e.asked).toHaveLength(1);
  });

  it('nobody approves in time: the connection is refused and the request stays pending', async () => {
    const e = await engine();
    const { id, token } = createAgentToken(e.db, e.clock, 'Codex');
    await expect(e.open('Codex', token)).rejects.toThrow(/approv/i);
    expect(listAgentTokens(e.db).find((t) => t.id === id)!.names).toEqual([expect.objectContaining({ name: 'Codex', status: 'pending' })]);
  });

  it('an app still waiting asks again, with a sound, each time it reconnects', async () => {
    const e = await engine({ renotifyMs: 0 });
    const { token } = createAgentToken(e.db, e.clock, 'Codex');
    await expect(e.open('Codex', token)).rejects.toThrow(/approv/i);
    await expect(e.open('Codex', token)).rejects.toThrow(/approv/i);
    expect(e.asked).toHaveLength(2);
    expect(e.asked.every((n) => n.sound === true)).toBe(true);
    expect(new Set(e.asked.map((n) => n.key)).size).toBe(2);
  });

  it('reconnects within a minute do not ask twice', async () => {
    const e = await engine();
    const { token } = createAgentToken(e.db, e.clock, 'Codex');
    await expect(e.open('Codex', token)).rejects.toThrow(/approv/i);
    await expect(e.open('Codex', token)).rejects.toThrow(/approv/i);
    expect(e.asked).toHaveLength(1);
  });

  it('a different app name on an approved token asks again; denying it keeps it out', async () => {
    const e = await engine();
    const { id, token } = createAgentToken(e.db, e.clock, 'Codex');
    e.approveSoon(id);
    await e.open('Codex', token);
    e.approveSoon(id, 'denied');
    await expect(e.open('Claude Code', token)).rejects.toThrow();
    await expect(e.open('claude code', token)).rejects.toThrow(/blocked/i);
  });

  it('revoking a token cuts off an open session at once', async () => {
    const e = await engine();
    const { id, token } = createAgentToken(e.db, e.clock, 'Codex');
    e.approveSoon(id);
    const c = await e.open('Codex', token);
    expect(await e.list(c)).toBe(true);
    setRevoked(e.db, e.clock, id, true);
    await expect(c.callTool({ name: 'list_projects', arguments: {} })).rejects.toThrow();
  });

  it('deleting a token removes it from the list and cuts off an open session', async () => {
    const e = await engine();
    const { id, token } = createAgentToken(e.db, e.clock, 'Codex');
    e.approveSoon(id);
    const c = await e.open('Codex', token);
    expect(await e.list(c)).toBe(true);
    deleteAgentToken(e.db, id);
    expect(listAgentTokens(e.db)).toEqual([]);
    expect(e.db.prepare('SELECT 1 FROM agent_token_names WHERE token_id = ?').all(id)).toEqual([]);
    await expect(c.callTool({ name: 'list_projects', arguments: {} })).rejects.toThrow();
  });

  it('deleting the shared legacy token clears the shared secret so it stops working for good', async () => {
    const e = await engine({ legacy: 'secret-token-1234567890' });
    e.db.prepare("INSERT INTO agent_clients(name, first_seen, last_seen, calls) VALUES ('Claude Code', '2026-11-01', '2026-11-20', 3)").run();
    const c = await e.open('Claude Code', 'secret-token-1234567890');
    expect(await e.list(c)).toBe(true);
    deleteAgentToken(e.db, 'legacy');
    expect(getSettings(e.db).mcp_token).toBeFalsy();
    expect(listAgentTokens(e.db)).toEqual([]);
    await expect(e.open('Claude Code', 'secret-token-1234567890')).rejects.toThrow();
    expect(listAgentTokens(e.db)).toEqual([]);
  });

  it('a deleted shared token is not minted again by a restart or by reading the connect info; rotating brings one back', async () => {
    const e = await engine({ legacy: 'secret-token-1234567890' });
    expect(legacyState(e.db)).toBe('unused');
    await e.open('Claude Code', 'secret-token-1234567890').catch(() => {});
    expect(legacyState(e.db)).toBe('active');
    deleteAgentToken(e.db, 'legacy');
    expect(legacyState(e.db)).toBe('retired');
    expect(ensureMcpToken(e.store)).toBe('');
    const app = createApp({ store: e.store, db: e.db, clock: e.clock });
    expect(((await (await app.request('/api/mcp/connect')).json()) as { token: string }).token).toBe('');
    expect(getSettings(e.db).mcp_token).toBeFalsy();
    const rotated = (await (await app.request('/api/mcp/token/rotate', { method: 'POST' })).json()) as { token: string };
    expect(rotated.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(legacyState(e.db)).toBe('unused');
  });

  it('no token at all is refused, even with no shared token set', async () => {
    const e = await engine();
    const bare = await fetch(e.url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{}' });
    expect(bare.status).toBe(401);
  });

  it('the shared legacy token keeps working for apps seen before; a new app on it asks first', async () => {
    const e = await engine({ legacy: 'secret-token-1234567890' });
    e.db.prepare("INSERT INTO agent_clients(name, first_seen, last_seen, calls) VALUES ('Claude Code', '2026-11-01', '2026-11-20', 3)").run();
    const c = await e.open('claude code', 'secret-token-1234567890');
    expect(await e.list(c)).toBe(true);
    expect(e.asked).toHaveLength(0);
    await expect(e.open('Cursor', 'secret-token-1234567890')).rejects.toThrow(/approv/i);
    expect(listAgentTokens(e.db).find((t) => t.legacy)!.names.map((n) => [n.norm, n.status])).toEqual(
      expect.arrayContaining([
        ['claude code', 'allowed'],
        ['cursor', 'pending'],
      ]),
    );
  });

  it('routes: create returns the token once with snippets, list hides it, revoke and decide work', async () => {
    const s = setup();
    const app = createApp({ store: s.store, db: s.db, clock: s.clock });
    const j = async (method: string, path: string, body?: unknown) => {
      const r = await app.request(path, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: r.status, body: (await r.json()) as any };
    };
    expect((await j('POST', '/api/agents/tokens', { label: '' })).status).toBe(400);
    const made = await j('POST', '/api/agents/tokens', { label: 'Cursor' });
    expect(made.status).toBe(201);
    expect(made.body.snippets.cursor).toContain(made.body.token);
    const listed = await j('GET', '/api/agents/tokens');
    expect(JSON.stringify(listed.body)).not.toContain(made.body.token);
    expect(listed.body).toEqual([expect.objectContaining({ id: made.body.id, label: 'Cursor' })]);
    expect((await j('POST', `/api/agents/tokens/${made.body.id}/revoke`, { revoked: true })).body.revokedAt).toEqual(expect.any(String));
    expect((await j('POST', `/api/agents/tokens/${made.body.id}/revoke`, { revoked: false })).body.revokedAt).toBeNull();
    s.db.prepare("INSERT INTO agent_token_names(token_id, name, norm, status, first_seen) VALUES (?, 'Cursor', 'cursor', 'pending', '2026-12-12')").run(made.body.id);
    expect((await j('POST', `/api/agents/tokens/${made.body.id}/decide`, { norm: 'cursor', status: 'allowed' })).body.names).toEqual([expect.objectContaining({ status: 'allowed' })]);
    expect((await j('POST', '/api/agents/tokens/nope/revoke', { revoked: true })).status).toBe(404);
    const gone = await app.request(`/api/agents/tokens/${made.body.id}`, { method: 'DELETE' });
    expect(gone.status).toBe(204);
    expect((await j('GET', '/api/agents/tokens')).body).toEqual([]);
    expect((await app.request('/api/agents/tokens/nope', { method: 'DELETE' })).status).toBe(404);
  });
});
