import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { lastBackup, snapshot, startBackups } from '../backup.js';
import { systemClock } from '../clock.js';
import { openDb } from '../db/open.js';
import { Store } from '../domain/store.js';
import { getSettings } from '../domain/settings.js';
import { ensureMcpToken } from '../mcp/connect.js';
import { mountMcp } from '../mcp/http.js';
import { createApp } from './app.js';
import { readyLine, removeRuntime, runtimePath, watchLifeline, writeRuntime } from './runtime.js';
import { resolveUiDir } from './ui-dir.js';

const dbPath = process.env.GAMEPLAN_DB ?? join(homedir(), 'Library', 'Application Support', 'Gameplan', 'gameplan.db');
const backupDir = join(dirname(dbPath), 'backups');
/** Set by the single-executable build (scripts/build-engine.mjs); undefined under tsx or tsc output. */
declare const __GAMEPLAN_VERSION__: string | undefined;
const bundled = typeof __GAMEPLAN_VERSION__ !== 'undefined';
const version = bundled
  ? __GAMEPLAN_VERSION__
  : (() => {
      try {
        return (JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string }).version;
      } catch {
        try {
          return (JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as { version: string }).version;
        } catch {
          return '0.0.0';
        }
      }
    })();

// The binary has no file-relative layout: it serves the UI only from GAMEPLAN_UI (the app passes its bundled copy).
const uiDir = bundled
  ? process.env.GAMEPLAN_UI
    ? resolveUiDir('/', process.env.GAMEPLAN_UI)
    : undefined
  : resolveUiDir(dirname(fileURLToPath(import.meta.url)), process.env.GAMEPLAN_UI);

const db = openDb(dbPath);
const clock = systemClock;
const store = new Store(db, clock);
ensureMcpToken(store);
const port = Number(process.env.GAMEPLAN_PORT ?? getSettings(db).port ?? 4747);
const stopBackups = startBackups(db, backupDir, clock);
let closeMcp = (): void => {};
const app = createApp({
  store,
  db,
  clock,
  uiDir,
  dbPath,
  version,
  port,
  backups: {
    last: () => lastBackup(backupDir),
    now: () => {
      snapshot(db, backupDir, clock, true);
      return lastBackup(backupDir);
    },
  },
  extend: (a) => (closeMcp = mountMcp(a, { store, db, clock, version })),
});

const runtimeFile = runtimePath(dbPath);
const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port }, (info) => {
  console.log(`gameplan listening on http://127.0.0.1:${info.port} (mcp: /mcp) · db ${dbPath}`);
  const rt = { port: info.port, pid: process.pid, version, startedAt: new Date().toISOString() };
  try {
    writeRuntime(runtimeFile, rt);
  } catch (e) {
    console.error(`gameplan could not write ${runtimeFile}: ${(e as Error).message}`);
  }
  console.log(readyLine(rt));
});
server.on('error', (err) => {
  const taken = (err as NodeJS.ErrnoException).code === 'EADDRINUSE';
  console.error(
    taken
      ? `gameplan cannot listen on 127.0.0.1:${port}: the port is already in use. Pick another with the "port" setting (App settings › Agents & MCP, or PATCH /api/settings {"port": N}) or set GAMEPLAN_PORT.`
      : `gameplan failed to listen on 127.0.0.1:${port}: ${err.message}`,
  );
  process.exit(1);
});

let stopping = false;
const shutdown = () => {
  if (stopping) return;
  stopping = true;
  removeRuntime(runtimeFile, process.pid);
  stopBackups();
  closeMcp();
  server.close();
  db.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
watchLifeline(process.stdin, process.env, shutdown);
