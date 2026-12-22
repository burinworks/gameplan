import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { StreamableHTTPTransport } from '@hono/mcp';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Hono } from 'hono';
import type { Clock } from '../clock.js';
import type { Store } from '../domain/store.js';
import type { Notice } from '../notify.js';
import { appRefusal, authorize, REFUSALS, sessionEnd, sessionRefusal, type Refusal } from './gate.js';
import { askName, isRevoked, nameStatus, normalizeName, touchToken, type NameStatus } from './tokens.js';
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
  approvalRenotifyMs?: number;
  onApproval?: (n: Notice, still: () => boolean) => void;
}

const APPROVAL_WAIT_MS = 60_000;
const APPROVAL_RENOTIFY_MS = 60_000;

const rpcError = (message: string) => ({ jsonrpc: '2.0', error: { code: -32001, message }, id: null });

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
  const renotifyMs = deps.approvalRenotifyMs ?? APPROVAL_RENOTIFY_MS;
  const lastAsked = new Map<string, number>();
  const label = (id: string) => (deps.db.prepare('SELECT label FROM agent_tokens WHERE id = ?').get(id) as { label: string } | undefined)?.label ?? 'a token';

  const approval = async (tokenId: string, name: string): Promise<NameStatus | 'gone'> => {
    let status = askName(deps.db, deps.clock, tokenId, name);
    if (status !== 'pending') return status;
    const ask = `${tokenId}:${normalizeName(name)}`;
    const now = Date.now();
    const last = lastAsked.get(ask);
    if (last === undefined || now - last >= renotifyMs) {
      lastAsked.set(ask, now);
      deps.onApproval?.(
        {
          key: `approve:${ask}:${now}`,
          title: `Allow “${name.trim() || 'Unknown app'}” to use Gameplan?`,
          body: `It is waiting to start, connected with the “${label(tokenId)}” token. Open AI Agents to allow or block it.`,
          path: '/settings/general',
          sound: true,
        },
        () => !isRevoked(deps.db, tokenId) && nameStatus(deps.db, tokenId, name) === 'pending',
      );
    }
    const until = Date.now() + waitMs;
    while (status === 'pending' && Date.now() < until) {
      await new Promise((r) => setTimeout(r, 100));
      if (isRevoked(deps.db, tokenId)) return 'gone';
      status = nameStatus(deps.db, tokenId, name) ?? 'pending';
    }
    return status;
  };
  const sessions = new Map<string, Session>();

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [id, s] of sessions)
      if (sessionEnd(deps.db, s, now)) {
        sessions.delete(id);
        void s.transport.close().catch(() => {});
      }
  }, 60_000);
  sweep.unref();

  app.all('/mcp', async (c) => {
    const refuse = (why: Refusal) => {
      if (why === 'unauthorized') c.header('www-authenticate', 'Bearer');
      return c.json(rpcError(REFUSALS[why].message), REFUSALS[why].status);
    };
    const gate = authorize(deps.db, deps.clock, c.req.header('authorization'));
    if (gate.kind === 'refused') return refuse(gate.why);
    const { tokenId } = gate;
    const sid = c.req.header('mcp-session-id');
    if (sid) {
      const s = sessions.get(sid);
      if (!s) return refuse('no_session');
      const why = sessionRefusal(deps.db, s, tokenId);
      if (why) return refuse(why);
      s.lastUsed = Date.now();
      touchToken(deps.db, deps.clock, tokenId);
      return s.transport.handleRequest(c);
    }
    const name = await initializeName(c.req.raw);
    if (name === null) return refuse('not_initialized');
    const status = await approval(tokenId, name);
    if (status === 'gone') return refuse('unauthorized');
    const refusal = appRefusal(deps.db, status, name);
    if (refusal) return refuse(refusal);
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
