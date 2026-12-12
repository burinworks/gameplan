import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { StreamableHTTPTransport } from '@hono/mcp';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Hono } from 'hono';
import type { Clock } from '../clock.js';
import { getSettings } from '../domain/settings.js';
import type { Store } from '../domain/store.js';
import type { Notice } from '../notify.js';
import { askName, findTokenId, isRevoked, nameStatus, normalizeName, touchToken, type NameStatus } from './tokens.js';
import { INSTRUCTIONS, registerTools } from './tools.js';

interface Session {
  transport: StreamableHTTPTransport;
  server: McpServer;
  lastUsed: number;
  tokenId: string;
  name: string;
}

export interface McpDeps {
  store: Store;
  db: DatabaseSync;
  clock: Clock;
  version?: string;
  approvalWaitMs?: number;
  onApproval?: (n: Notice) => void;
}

const IDLE_MS = 6 * 60 * 60 * 1000;

const APPROVAL_WAIT_MS = 60_000;

const rpcError = (message: string) => ({ jsonrpc: '2.0', error: { code: -32001, message }, id: null });
const BLOCKED = 'This app is blocked in Gameplan settings';
const WAITING = 'Waiting for approval in Gameplan › Settings › AI Agents. Allow this app there, then connect again.';

async function initializeName(req: Request): Promise<string | null> {
  if (req.method !== 'POST') return null;
  try {
    const body = (await req.clone().json()) as unknown;
    const msgs = Array.isArray(body) ? body : [body];
    const init = msgs.find((m) => (m as { method?: unknown })?.method === 'initialize') as { params?: { clientInfo?: { name?: unknown } } } | undefined;
    if (!init) return null;
    const name = init.params?.clientInfo?.name;
    return typeof name === 'string' && name.trim() ? name : 'Unknown app';
  } catch {
    return null;
  }
}

export function mountMcp(app: Hono, deps: McpDeps): () => void {
  const waitMs = deps.approvalWaitMs ?? APPROVAL_WAIT_MS;
  const label = (id: string) => (deps.db.prepare('SELECT label FROM agent_tokens WHERE id = ?').get(id) as { label: string } | undefined)?.label ?? 'a token';

  const approval = async (tokenId: string, name: string): Promise<NameStatus> => {
    let status = askName(deps.db, deps.clock, tokenId, name);
    if (status !== 'pending') return status;
    deps.onApproval?.({
      key: `approve:${tokenId}:${normalizeName(name)}`,
      title: `Allow “${name.trim() || 'Unknown app'}” to use Gameplan?`,
      body: `It connected with the “${label(tokenId)}” token. Open AI Agents to allow or block it.`,
      path: '/settings/general',
    });
    const until = Date.now() + waitMs;
    while (status === 'pending' && Date.now() < until) {
      await new Promise((r) => setTimeout(r, 100));
      status = nameStatus(deps.db, tokenId, name) ?? 'pending';
    }
    return status;
  };
  const sessions = new Map<string, Session>();

  const sweep = setInterval(() => {
    const cutoff = Date.now() - IDLE_MS;
    for (const [id, s] of sessions)
      if (s.lastUsed < cutoff) {
        sessions.delete(id);
        void s.transport.close().catch(() => {});
      }
  }, 60_000);
  sweep.unref();

  app.all('/mcp', async (c) => {
    if (!getSettings(deps.db).mcp_enabled) return c.json(rpcError('Gameplan’s MCP server is turned off. Turn it on in Gameplan › Settings › General.'), 503);
    const bearer = /^Bearer\s+(.+)$/i.exec(c.req.header('authorization') ?? '')?.[1]?.trim() ?? '';
    const tokenId = findTokenId(deps.db, deps.clock, bearer);
    if (!tokenId || isRevoked(deps.db, tokenId)) {
      c.header('www-authenticate', 'Bearer');
      return c.json(rpcError('Unauthorized — send Authorization: Bearer <token from Gameplan › Settings › AI Agents>'), 401);
    }
    const sid = c.req.header('mcp-session-id');
    if (sid) {
      const s = sessions.get(sid);
      if (!s) return c.json(rpcError('Session not found — re-initialize'), 404);
      if (s.tokenId !== tokenId) return c.json(rpcError('This session belongs to another token'), 403);
      if (nameStatus(deps.db, tokenId, s.name) !== 'allowed') return c.json(rpcError(BLOCKED), 403);
      s.lastUsed = Date.now();
      touchToken(deps.db, deps.clock, tokenId);
      return s.transport.handleRequest(c);
    }
    const name = await initializeName(c.req.raw);
    if (name === null) return c.json(rpcError('Bad Request: start with initialize'), 400);
    const status = await approval(tokenId, name);
    if (status === 'denied') return c.json(rpcError(BLOCKED), 403);
    if (status === 'pending') return c.json(rpcError(WAITING), 403);
    touchToken(deps.db, deps.clock, tokenId);
    const server = new McpServer({ name: 'gameplan', version: deps.version ?? '0.1.0' }, { instructions: INSTRUCTIONS });
    registerTools(server, { ...deps, actor: () => `ai:${server.server.getClientVersion()?.name || 'unknown'}` });
    const transport: StreamableHTTPTransport = new StreamableHTTPTransport({
      sessionIdGenerator: () => randomUUID(),
      onsessioninitialized: (id) => {
        sessions.set(id, { transport, server, lastUsed: Date.now(), tokenId, name });
      },
    });
    transport.onclose = () => {
      if (transport.sessionId) sessions.delete(transport.sessionId);
    };
    await server.connect(transport);
    return transport.handleRequest(c);
  });

  return () => {
    clearInterval(sweep);
    for (const s of sessions.values()) void s.transport.close().catch(() => {});
    sessions.clear();
  };
}
