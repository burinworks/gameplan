import { existsSync, mkdirSync, readdirSync, renameSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { Clock } from './clock.js';
import { getSettings, type Settings } from './domain/settings.js';
import { exportJson } from './export.js';

export const FILE_RE = /^gameplan-\d{4}-\d{2}-\d{2}(T\d{2})?\.json$/;
export const INTERVAL_MS = { hourly: 3_600_000, daily: 86_400_000, weekly: 604_800_000 } as const;
const TICK_MS = 5 * 60 * 1000;

function hourIn(iso: string, tz: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
}

export function backupDir(s: Pick<Settings, 'backup_dir'>, dbPath: string): string {
  return s.backup_dir ?? join(dirname(dbPath), 'backups');
}

export function snapshot(db: DatabaseSync, dir: string, clock: Clock, force = false): string {
  mkdirSync(dir, { recursive: true });
  const s = getSettings(db);
  const now = clock.now();
  const stamp = clock.today(s.time_zone) + (s.backup_every === 'hourly' ? `T${hourIn(now, s.time_zone)}` : '');
  const file = join(dir, `gameplan-${stamp}.json`);
  if (!force && existsSync(file)) return file;
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify({ ...exportJson(db), exportedAt: now }));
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
