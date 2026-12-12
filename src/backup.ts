import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { Clock } from './clock.js';
import { getSettings, type Settings } from './domain/settings.js';
import { exportJson } from './export.js';

export const FILE_RE = /^gameplan-\d{4}-\d{2}-\d{2}(T\d{2}(\d{4})?)?(-\d+)?\.json$/;
export const INTERVAL_MS = { hourly: 3_600_000, daily: 86_400_000, weekly: 604_800_000 } as const;
const TICK_MS = 5 * 60 * 1000;

function hourIn(iso: string, tz: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
}

function timeIn(iso: string, tz: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date(iso)).replace(/:/g, '');
}

function freeName(dir: string, base: string): string {
  let file = join(dir, `${base}.json`);
  for (let n = 2; existsSync(file); n++) file = join(dir, `${base}-${n}.json`);
  return file;
}

function withoutToken(data: ReturnType<typeof exportJson>): ReturnType<typeof exportJson> {
  const settings = (data.tables.settings ?? []) as { key?: string }[];
  return { ...data, tables: { ...data.tables, settings: settings.filter((r) => r.key !== 'mcp_token') } };
}

export function scrubTokens(dir: string): number {
  let n = 0;
  for (const f of backupFiles(dir)) {
    const path = join(dir, f);
    try {
      const raw = readFileSync(path, 'utf8');
      if (!raw.includes('mcp_token')) continue;
      const data = JSON.parse(raw) as ReturnType<typeof exportJson>;
      const st = statSync(path);
      const tmp = `${path}.tmp`;
      writeFileSync(tmp, JSON.stringify(withoutToken(data)));
      renameSync(tmp, path);
      utimesSync(path, st.atime, st.mtime);
      n++;
    } catch (err) {
      console.error(`gameplan: could not scrub ${f}: ${(err as Error).message}`);
    }
  }
  return n;
}

export function backupDir(s: Pick<Settings, 'backup_dir'>, dbPath: string): string {
  return s.backup_dir ?? join(dirname(dbPath), 'backups');
}

export function snapshot(db: DatabaseSync, dir: string, clock: Clock, force = false): string {
  mkdirSync(dir, { recursive: true });
  const s = getSettings(db);
  const now = clock.now();
  const day = clock.today(s.time_zone);
  const scheduled = join(dir, `gameplan-${day}${s.backup_every === 'hourly' ? `T${hourIn(now, s.time_zone)}` : ''}.json`);
  if (!force && existsSync(scheduled)) return scheduled;
  const file = existsSync(scheduled) ? freeName(dir, `gameplan-${day}T${timeIn(now, s.time_zone)}`) : scheduled;
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify({ ...withoutToken(exportJson(db)), exportedAt: now }));
  renameSync(tmp, file);
  const at = new Date(now);
  utimesSync(file, at, at);
  return file;
}

function backupFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => FILE_RE.test(f))
    .sort();
}

export function rotate(dir: string, keep = 30): void {
  const files = backupFiles(dir);
  for (const f of files.slice(0, Math.max(0, files.length - keep))) unlinkSync(join(dir, f));
}

export function listBackups(dir: string): { file: string; at: string; bytes: number }[] {
  return backupFiles(dir)
    .reverse()
    .map((file) => {
      const st = statSync(join(dir, file));
      return { file, at: st.mtime.toISOString(), bytes: st.size };
    });
}

export function backupTick(db: DatabaseSync, dir: string, clock: Clock): boolean {
  const s = getSettings(db);
  if (s.backup_every === 'off') return false;
  const newest = listBackups(dir)[0];
  const due = !newest || Date.parse(clock.now()) - Date.parse(newest.at) >= INTERVAL_MS[s.backup_every as keyof typeof INTERVAL_MS];
  if (due) snapshot(db, dir, clock, true);
  rotate(dir, s.backup_keep);
  return due;
}

export function lastBackup(dir: string): { file: string; at: string } | null {
  const f = backupFiles(dir).at(-1);
  if (!f) return null;
  return { file: f, at: statSync(join(dir, f)).mtime.toISOString() };
}

export function startBackups(db: DatabaseSync, dirFor: () => string, clock: Clock): () => void {
  try {
    scrubTokens(dirFor());
  } catch (err) {
    console.error(`gameplan backup scrub failed: ${(err as Error).message}`);
  }
  const run = () => {
    try {
      backupTick(db, dirFor(), clock);
    } catch (err) {
      console.error(`gameplan backup failed: ${(err as Error).message}`);
    }
  };
  run();
  const t = setInterval(run, TICK_MS);
  t.unref();
  return () => clearInterval(t);
}
