import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { backupDir, lastBackup, listBackups, snapshot, startBackups } from '../backup.js';
import { systemClock } from '../clock.js';
import { openDb } from '../db/open.js';
import { Store } from '../domain/store.js';
import { brokenMilestones, repairMilestoneDates } from '../domain/milestone-dates.js';
import { getSettings, seedDefaultPort } from '../domain/settings.js';
import { purgeAgentActivity, purgeArchivedProjects, purgeInbox, startMaintenance } from '../maintenance.js';
import { startNotices, type Notice, type NoticeDesk } from '../notify.js';
import { finishMove, locateDb } from '../storage.js';
import { ensureMcpToken } from '../mcp/connect.js';
import { mountMcp } from '../mcp/http.js';
import { onboardingBoot } from '../demo/boot.js';
import { createApp } from './app.js';
import { createBoot } from './boot.js';
import { readyLine, removeRuntime, runtimePath, watchLifeline, writeRuntime } from './runtime.js';
import { resolveUiDir } from './ui-dir.js';

const defaultDbPath = join(process.env.GAMEPLAN_DATA_DIR ?? join(homedir(), 'Library', 'Application Support', 'Gameplan'), 'gameplan.db');
const pointerFile = join(dirname(defaultDbPath), 'db-location.json');
const location = locateDb(process.env, pointerFile, defaultDbPath);
const dbPath = location.path;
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

const uiDir = bundled
  ? process.env.GAMEPLAN_UI
    ? resolveUiDir('/', process.env.GAMEPLAN_UI)
    : undefined
  : resolveUiDir(dirname(fileURLToPath(import.meta.url)), process.env.GAMEPLAN_UI);

const db = openDb(dbPath);
if (location.kind === 'pending') finishMove(pointerFile, dbPath);
const clock = systemClock;
const store = new Store(db, clock);
seedDefaultPort(db, process.env.GAMEPLAN_DEFAULT_PORT);
const port = Number(process.env.GAMEPLAN_PORT ?? getSettings(db).port ?? 4747);
const backupsAt = () => backupDir(getSettings(db), process.env.GAMEPLAN_DB ? dbPath : defaultDbPath);
const noticeSubs = new Set<(n: Notice) => void>();
const emitNotice = (n: Notice): boolean => (noticeSubs.forEach((f) => f(n)), noticeSubs.size > 0);
let desk: NoticeDesk | null = null;
const notices = {
  on: (fn: (n: Notice) => void) => {
    noticeSubs.add(fn);
    desk?.flush();
    return () => void noticeSubs.delete(fn);
  },
};
const boot = createBoot(() => {
  ensureMcpToken(store);
  if (brokenMilestones(db)) {
    const file = snapshot(db, backupsAt(), clock, true);
    console.log(`gameplan: gave ${repairMilestoneDates(db, store.today())} milestones a start and due date (backup ${file})`);
  }
  onboardingBoot(db, clock);
  const started = startNotices(db, clock, emitNotice, (fn) => store.onChange(fn));
  desk = started;
  return [
    startBackups(db, backupsAt, clock),
    startMaintenance(db, clock, [
      (d, today, s) => void purgeInbox(d, today, s.inbox_clear_days),
      (d, today, s) => void purgeArchivedProjects(d, today, s.archive_purge_days),
      (d, today, s) => void purgeAgentActivity(d, today, s.activity_keep_days),
    ]),
    () => {
      desk = null;
      started.stop();
    },
  ];
});
let closeMcp = (): void => {};
const app = createApp({
  notices,
  store,
  db,
  clock,
  uiDir,
  dbPath,
  version,
  port,
  storage: { dbPath, pointerFile, backupDir: backupsAt, pinned: location.kind === 'pinned' },
  backups: {
    last: () => lastBackup(backupsAt()),
    now: () => {
      snapshot(db, backupsAt(), clock, true);
      return lastBackup(backupsAt());
    },
    list: () => ({ dir: backupsAt(), items: listBackups(backupsAt()) }),
  },
  extend: (a) => (closeMcp = mountMcp(a, { store, db, clock, version, onApproval: (n, still) => void desk?.send(n, still) })),
});

const runtimeFile = runtimePath(process.env.GAMEPLAN_DB ? dbPath : defaultDbPath);
const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port }, (info) => {
  if (!boot.fire('bound')) return;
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
  boot.fire('bind_failed');
  const taken = (err as NodeJS.ErrnoException).code === 'EADDRINUSE';
  console.error(
    taken
      ? `gameplan cannot listen on 127.0.0.1:${port}: the port is already in use. Pick another with the "port" setting (Settings › Agents & MCP, or PATCH /api/settings {"port": N}) or set GAMEPLAN_PORT.`
      : `gameplan failed to listen on 127.0.0.1:${port}: ${err.message}`,
  );
  process.exit(1);
});

const shutdown = () => {
  if (!boot.fire('signal')) return;
  removeRuntime(runtimeFile, process.pid);
  closeMcp();
  server.close();
  db.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
watchLifeline(process.stdin, process.env, shutdown);
