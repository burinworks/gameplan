import type { DatabaseSync } from 'node:sqlite';
import type { Clock } from '../clock.js';
import { getSettings } from '../domain/settings.js';
import { findTokenId, isRevoked, nameStatus, normalizeName, type NameState } from './tokens.js';

export type Refusal = 'disabled' | 'unauthorized' | 'no_session' | 'wrong_token' | 'blocked' | 'waiting' | 'not_initialized';

export const REFUSALS: Readonly<Record<Refusal, { status: 400 | 401 | 403 | 404 | 503; message: string }>> = {
  disabled: { status: 503, message: 'Gameplan’s MCP server is turned off. Turn it on in Gameplan › Settings › General.' },
  unauthorized: { status: 401, message: 'Unauthorized — send Authorization: Bearer <token from Gameplan › Settings › AI Agents>' },
  no_session: { status: 404, message: 'Session not found — re-initialize' },
  wrong_token: { status: 403, message: 'This session belongs to another token' },
  blocked: { status: 403, message: 'This app is blocked in Gameplan settings' },
  waiting: { status: 403, message: 'Waiting for approval in Gameplan › Settings › AI Agents. Allow this app there, then connect again.' },
  not_initialized: { status: 400, message: 'Bad Request: start with initialize' },
};

export type Gate = { kind: 'ok'; tokenId: string } | { kind: 'refused'; why: 'disabled' | 'unauthorized' };

export function authorize(db: DatabaseSync, clock: Clock, authorization: string | undefined): Gate {
  if (!getSettings(db).mcp_enabled) return { kind: 'refused', why: 'disabled' };
  const bearer = /^Bearer\s+(.+)$/i.exec(authorization ?? '')?.[1]?.trim() ?? '';
  const tokenId = findTokenId(db, clock, bearer);
  if (!tokenId || isRevoked(db, tokenId)) return { kind: 'refused', why: 'unauthorized' };
  return { kind: 'ok', tokenId };
}

export function nameRefusal(status: NameState): Refusal | null {
  switch (status) {
    case 'allowed':
      return null;
    case 'denied':
      return 'blocked';
    case 'pending':
    case 'unknown':
      return 'waiting';
  }
}

export function isBlockedApp(db: DatabaseSync, name: string): boolean {
  const norm = normalizeName(name);
  return getSettings(db).agent_blocklist.some((n) => normalizeName(n) === norm);
}

export function appRefusal(db: DatabaseSync, status: NameState, name: string): Refusal | null {
  return isBlockedApp(db, name) ? 'blocked' : nameRefusal(status);
}

export type SessionEnd = 'idle' | 'revoked';

export const SESSION_IDLE_MS = 6 * 60 * 60 * 1000;

export function sessionEnd(db: DatabaseSync, s: { tokenId: string; lastUsed: number }, now: number): SessionEnd | null {
  if (isRevoked(db, s.tokenId)) return 'revoked';
  return s.lastUsed < now - SESSION_IDLE_MS ? 'idle' : null;
}

export function sessionRefusal(db: DatabaseSync, s: { tokenId: string; name: string }, tokenId: string): Refusal | null {
  if (s.tokenId !== tokenId) return 'wrong_token';
  return appRefusal(db, nameStatus(db, tokenId, s.name) ?? 'unknown', s.name);
}
