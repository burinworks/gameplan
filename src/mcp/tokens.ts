import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Clock } from '../clock.js';
import { defineMachine } from '../domain/machine.js';
import { getSettings } from '../domain/settings.js';
import { GameplanError } from '../domain/types.js';

export type NameStatus = 'pending' | 'allowed' | 'denied';
export type NameState = NameStatus | 'unknown';
export type NameEvent = 'ask' | 'allow' | 'deny';

export const nameLifecycle = defineMachine<NameState, NameEvent>({
  name: 'agent app approval',
  initial: 'unknown',
  transitions: {
    unknown: { ask: 'pending' },
    pending: { allow: 'allowed', deny: 'denied' },
    allowed: { deny: 'denied' },
    denied: { allow: 'allowed' },
  },
});
export interface TokenName {
  name: string;
  norm: string;
  status: NameStatus;
  firstSeen: string;
}
export interface AgentToken {
  id: string;
  label: string;
  legacy: boolean;
  createdAt: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
  calls: number;
  names: TokenName[];
}

const LEGACY_ID = 'legacy';
const LEGACY_LABEL = 'Shared token (legacy)';
const RETIRED_KEY = 'mcp_token_retired';

export type LegacyState = 'absent' | 'unused' | 'active' | 'revoked' | 'retired';

export function legacyState(db: DatabaseSync): LegacyState {
  if (db.prepare('SELECT 1 FROM settings WHERE key = ?').get(RETIRED_KEY)) return 'retired';
  if (!getSettings(db).mcp_token) return 'absent';
  const row = db.prepare('SELECT revoked_at FROM agent_tokens WHERE id = ?').get(LEGACY_ID) as { revoked_at: string | null } | undefined;
  return !row ? 'unused' : row.revoked_at === null ? 'active' : 'revoked';
}

export function reviveLegacy(db: DatabaseSync): void {
  db.prepare('DELETE FROM settings WHERE key = ?').run(RETIRED_KEY);
}

export function normalizeName(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/[​-‏⁠﻿­]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

export function createAgentToken(db: DatabaseSync, clock: Clock, label: string): { id: string; token: string } {
  const clean = label.trim();
  if (!clean || clean.length > 80) throw new GameplanError('invalid', 'label must be 1–80 characters');
  const token = randomBytes(32).toString('base64url');
  const id = randomUUID();
  db.prepare('INSERT INTO agent_tokens(id, label, hash, created_at) VALUES (?, ?, ?, ?)').run(id, clean, hashToken(token), clock.now());
  return { id, token };
}

function ensureLegacy(db: DatabaseSync, clock: Clock): void {
  if (db.prepare('SELECT 1 FROM agent_tokens WHERE id = ?').get(LEGACY_ID)) return;
  const now = clock.now();
  db.prepare('INSERT INTO agent_tokens(id, label, hash, legacy, created_at) VALUES (?, ?, ?, 1, ?)').run(LEGACY_ID, LEGACY_LABEL, LEGACY_ID, now);
  const seen = db.prepare('SELECT name, first_seen FROM agent_clients').all() as { name: string; first_seen: string }[];
  const add = db.prepare("INSERT OR IGNORE INTO agent_token_names(token_id, name, norm, status, first_seen, decided_at) VALUES (?, ?, ?, 'allowed', ?, ?)");
  for (const c of seen) add.run(LEGACY_ID, c.name, normalizeName(c.name), c.first_seen, now);
}

function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function findTokenId(db: DatabaseSync, clock: Clock, token: string): string | null {
  if (!token) return null;
  const legacy = getSettings(db).mcp_token;
  if (legacy && sameSecret(token, legacy)) {
    ensureLegacy(db, clock);
    return LEGACY_ID;
  }
  const row = db.prepare('SELECT id FROM agent_tokens WHERE hash = ? AND legacy = 0').get(hashToken(token)) as { id: string } | undefined;
  return row?.id ?? null;
}

export function isRevoked(db: DatabaseSync, id: string): boolean {
  const row = db.prepare('SELECT revoked_at FROM agent_tokens WHERE id = ?').get(id) as { revoked_at: string | null } | undefined;
  return !row || row.revoked_at !== null;
}

export function nameStatus(db: DatabaseSync, id: string, name: string): NameStatus | null {
  const row = db.prepare('SELECT status FROM agent_token_names WHERE token_id = ? AND norm = ?').get(id, normalizeName(name)) as { status: NameStatus } | undefined;
  return row?.status ?? null;
}

export function askName(db: DatabaseSync, clock: Clock, id: string, name: string): NameStatus {
  const cur = nameStatus(db, id, name);
  if (cur) return cur;
  db.prepare("INSERT INTO agent_token_names(token_id, name, norm, status, first_seen) VALUES (?, ?, ?, 'pending', ?)").run(id, name.trim() || 'Unknown app', normalizeName(name), clock.now());
  return 'pending';
}

export function touchToken(db: DatabaseSync, clock: Clock, id: string): void {
  db.prepare('UPDATE agent_tokens SET last_used_at = ?, calls = calls + 1 WHERE id = ?').run(clock.now(), id);
}

function mustExist(db: DatabaseSync, id: string): void {
  if (!db.prepare('SELECT 1 FROM agent_tokens WHERE id = ?').get(id)) throw new GameplanError('not_found', 'token not found');
}

export function setRevoked(db: DatabaseSync, clock: Clock, id: string, revoked: boolean): AgentToken {
  mustExist(db, id);
  db.prepare('UPDATE agent_tokens SET revoked_at = ? WHERE id = ?').run(revoked ? clock.now() : null, id);
  return getAgentToken(db, id)!;
}

export function deleteAgentToken(db: DatabaseSync, id: string): void {
  mustExist(db, id);
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM agent_token_names WHERE token_id = ?').run(id);
    db.prepare('DELETE FROM agent_tokens WHERE id = ?').run(id);
    if (id === LEGACY_ID) {
      db.prepare("DELETE FROM settings WHERE key = 'mcp_token'").run();
      db.prepare("INSERT INTO settings (key, value_json) VALUES (?, 'true') ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json").run(RETIRED_KEY);
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export function decide(db: DatabaseSync, clock: Clock, id: string, norm: string, status: 'allowed' | 'denied'): AgentToken {
  mustExist(db, id);
  const cur = db.prepare('SELECT status FROM agent_token_names WHERE token_id = ? AND norm = ?').get(id, norm) as { status: NameStatus } | undefined;
  if (!cur) throw new GameplanError('not_found', 'no such app on this token');
  const next = nameLifecycle.next(cur.status, status === 'allowed' ? 'allow' : 'deny');
  if (next !== null) db.prepare('UPDATE agent_token_names SET status = ?, decided_at = ? WHERE token_id = ? AND norm = ?').run(next, clock.now(), id, norm);
  return getAgentToken(db, id)!;
}

type Row = { id: string; label: string; legacy: number; created_at: string; revoked_at: string | null; last_used_at: string | null; calls: number };

function toToken(db: DatabaseSync, r: Row): AgentToken {
  const names = db
    .prepare("SELECT name, norm, status, first_seen AS firstSeen FROM agent_token_names WHERE token_id = ? ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, first_seen")
    .all(r.id) as unknown as TokenName[];
  return { id: r.id, label: r.label, legacy: r.legacy === 1, createdAt: r.created_at, revokedAt: r.revoked_at, lastUsedAt: r.last_used_at, calls: r.calls, names };
}

export function getAgentToken(db: DatabaseSync, id: string): AgentToken | null {
  const r = db.prepare('SELECT * FROM agent_tokens WHERE id = ?').get(id) as Row | undefined;
  return r ? toToken(db, r) : null;
}

export function listAgentTokens(db: DatabaseSync): AgentToken[] {
  const rows = db.prepare('SELECT * FROM agent_tokens ORDER BY legacy, created_at').all() as Row[];
  return rows.map((r) => toToken(db, r));
}
