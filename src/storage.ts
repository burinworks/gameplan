import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Clock } from './clock.js';
import { GameplanError } from './domain/types.js';

export type VerifyResult = { ok: boolean; first?: string; at: string };
const VERIFY_KEY = 'last_verify';
const DB_NAME = 'gameplan.db';

const size = (p: string) => (existsSync(p) ? statSync(p).size : 0);
const dbBytes = (path: string) => size(path) + size(`${path}-wal`);

function dirBytes(dir: string): number {
  if (!existsSync(dir)) return 0;
  return readdirSync(dir).reduce((n, f) => n + size(join(dir, f)), 0);
}

function readVerify(db: DatabaseSync): VerifyResult | null {
  const r = db.prepare('SELECT value_json FROM settings WHERE key = ?').get(VERIFY_KEY) as { value_json: string } | undefined;
  return r ? (JSON.parse(r.value_json) as VerifyResult) : null;
}

export function storageInfo(db: DatabaseSync, dbPath: string, backupDir: string) {
  return { dbPath, dbBytes: dbBytes(dbPath), backupBytes: dirBytes(backupDir), lastVerify: readVerify(db) };
}

export function optimize(db: DatabaseSync, dbPath: string): { before: number; after: number } {
  const before = dbBytes(dbPath);
  db.exec('VACUUM');
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  return { before, after: dbBytes(dbPath) };
}

export function verify(db: DatabaseSync, clock: Clock): VerifyResult {
  const at = clock.now();
  let res: VerifyResult;
  try {
    const rows = db.prepare('PRAGMA integrity_check').all() as { integrity_check: string }[];
    const first = rows[0]?.integrity_check;
    res = first === 'ok' ? { ok: true, at } : { ok: false, first: first ?? 'unknown error', at };
  } catch (err) {
    res = { ok: false, first: (err as Error).message, at };
  }
  try {
    db.prepare('INSERT INTO settings (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json').run(VERIFY_KEY, JSON.stringify(res));
  } catch {
  }
  return res;
}

function writePointer(pointerFile: string, value: { dbPath: string; previous?: string }): void {
  mkdirSync(dirname(pointerFile), { recursive: true });
  const tmp = `${pointerFile}.tmp`;
  writeFileSync(tmp, JSON.stringify(value));
  renameSync(tmp, pointerFile);
}

export const PINNED_MESSAGE = 'The database location is set by GAMEPLAN_DB. Start Gameplan without it to move the database.';

export function moveDb(db: DatabaseSync, from: string, toDir: string, pointerFile: string): { dbPath: string } {
  const target = join(toDir, DB_NAME);
  if (target === from) throw new GameplanError('invalid', 'The database is already in this folder');
  if (existsSync(target)) throw new GameplanError('invalid', 'This folder already has a gameplan.db');
  let created = false;
  try {
    mkdirSync(toDir, { recursive: true });
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    db.prepare('VACUUM INTO ?').run(target);
    created = true;
    const copy = new DatabaseSync(target, { readOnly: true });
    try {
      const check = (copy.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check;
      if (check !== 'ok') throw new Error(`the copy failed its check: ${check}`);
    } finally {
      copy.close();
    }
    writePointer(pointerFile, { dbPath: target, previous: from });
    return { dbPath: target };
  } catch (err) {
    if (created || existsSync(target)) {
      for (const f of [target, `${target}-wal`, `${target}-shm`]) if (existsSync(f)) unlinkSync(f);
    }
    if (err instanceof GameplanError) throw err;
    throw new GameplanError('invalid', `Could not move the database: ${(err as Error).message}`);
  }
}

function readPointer(pointerFile: string): { dbPath?: string; previous?: string } | null {
  try {
    return JSON.parse(readFileSync(pointerFile, 'utf8')) as { dbPath?: string; previous?: string };
  } catch {
    return null;
  }
}

export type DbLocation =
  | { kind: 'pinned'; path: string }
  | { kind: 'default'; path: string }
  | { kind: 'settled'; path: string }
  | { kind: 'pending'; path: string; previous: string };

export function locateDb(env: Record<string, string | undefined>, pointerFile: string, fallback: string): DbLocation {
  if (env.GAMEPLAN_DB) return { kind: 'pinned', path: env.GAMEPLAN_DB };
  const p = readPointer(pointerFile);
  if (!p?.dbPath) return { kind: 'default', path: fallback };
  if (!existsSync(p.dbPath)) throw new Error(`Gameplan's database at ${p.dbPath} is not available. Connect the disk or folder it lives on, then open Gameplan again.`);
  return p.previous && p.previous !== p.dbPath ? { kind: 'pending', path: p.dbPath, previous: p.previous } : { kind: 'settled', path: p.dbPath };
}

export function resolveDbPath(env: Record<string, string | undefined>, pointerFile: string, fallback: string): string {
  return locateDb(env, pointerFile, fallback).path;
}

export function finishMove(pointerFile: string, openedPath: string): void {
  const p = readPointer(pointerFile);
  if (!p?.previous || p.dbPath !== openedPath || p.previous === openedPath) return;
  for (const f of [p.previous, `${p.previous}-wal`, `${p.previous}-shm`]) {
    try {
      if (existsSync(f)) unlinkSync(f);
    } catch (err) {
      console.error(`gameplan: could not remove ${f}: ${(err as Error).message}`);
    }
  }
  writePointer(pointerFile, { dbPath: p.dbPath });
}
