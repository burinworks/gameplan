import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

/** The single-executable engine has no migrations folder: its build inlines them here (file name → SQL). */
declare const __GAMEPLAN_MIGRATIONS__: Record<string, string> | undefined;

function migrationFiles(): Array<{ f: string; sql: () => string }> {
  if (typeof __GAMEPLAN_MIGRATIONS__ !== 'undefined')
    return Object.entries(__GAMEPLAN_MIGRATIONS__).map(([f, sql]) => ({ f, sql: () => sql }));
  const dir = migrationsDir();
  return readdirSync(dir).map((f) => ({ f, sql: () => readFileSync(join(dir, f), 'utf8') }));
}

function migrationsDir(): string {
  // Works from src/db (tsx) and dist/src/db (compiled): walk up to the package root.
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 5; i++) {
    try {
      readdirSync(join(dir, 'migrations'));
      return join(dir, 'migrations');
    } catch {
      dir = dirname(dir);
    }
  }
  throw new Error('migrations directory not found');
}

export function openDb(path: string): DatabaseSync {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON');
  if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  migrate(db);
  return db;
}

function migrate(db: DatabaseSync): void {
  const current = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
  const files = migrationFiles()
    .map(({ f, sql }) => ({ f, sql, n: Number(/^(\d+)_.*\.sql$/.exec(f)?.[1]) }))
    .filter((x) => Number.isInteger(x.n) && x.n > current)
    .sort((a, b) => a.n - b.n);
  for (const { f, n, sql: read } of files) {
    const sql = read();
    // Table rebuilds need FKs off; the pragma is a no-op inside a transaction, so it goes around it.
    const fkOff = sql.split('\n', 1)[0]!.trim() === '-- gameplan: foreign_keys=off';
    if (fkOff) db.exec('PRAGMA foreign_keys = OFF');
    try {
      db.exec('BEGIN');
      try {
        db.exec(sql);
        db.exec(`PRAGMA user_version = ${n}`);
        if (fkOff) {
          const bad = db.prepare('PRAGMA foreign_key_check').all() as { table: string }[];
          if (bad.length) throw new Error(`foreign key violations in ${[...new Set(bad.map((b) => b.table))].join(', ')}`);
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw new Error(`migration ${f} failed: ${(err as Error).message}`);
      }
    } finally {
      if (fkOff) db.exec('PRAGMA foreign_keys = ON');
    }
  }
}
