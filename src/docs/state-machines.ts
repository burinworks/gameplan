import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { inboxLifecycle, taskLifecycle } from '../domain/lifecycle.js';
import { toMermaid, type Machine } from '../domain/machine.js';
import { nameLifecycle } from '../mcp/tokens.js';
import { bootLifecycle } from '../server/boot.js';

export const DOC_PATH = fileURLToPath(new URL('../../docs/state-machines.md', import.meta.url));

type AnyMachine = Machine<string, string>;

const TABLES: { machine: AnyMachine; source: string; notes: string[] }[] = [
  {
    machine: taskLifecycle as AnyMachine,
    source: 'src/domain/lifecycle.ts',
    notes: [
      'These are the moves Gameplan makes on its own. You can still set any status by hand (`update_task`, the status menu).',
      'When an agent would land on `done` and `agents_need_review` is on, the task lands on `review` instead (`routeTaskStatus`).',
      'Only you can `accept` or `send_back`. A `cancelled` task never moves on its own.',
      'Phases group the statuses: `open` (todo, doing), `review`, `closed` (done, cancelled). Use `taskPhase`, `isTaskOpen`, `isTaskClosed` instead of comparing strings.',
    ],
  },
  {
    machine: inboxLifecycle as AnyMachine,
    source: 'src/domain/lifecycle.ts',
    notes: ['The state is read from `triagedAt` and `archivedAt` with `inboxState`.', '`revert` is undoing the triage from Updates or the Undo toast.'],
  },
  {
    machine: nameLifecycle as AnyMachine,
    source: 'src/mcp/tokens.ts',
    notes: ['One row per app name per token. An app is let in only while `allowed`; it never goes back to `pending`.', 'A name on the `agent_blocklist` setting is refused at the same gate (`appRefusal`), whatever its state here.'],
  },
  {
    machine: bootLifecycle as AnyMachine,
    source: 'src/server/boot.ts',
    notes: ['Backups, maintenance, notices and the shared token start on `bound`, never before. An engine that cannot bind its port leaves the database as it found it.'],
  },
];

const OTHERS: [string, string, string][] = [
  ['MCP gate', 'src/mcp/gate.ts', '`authorize()` answers `ok` or `refused` with a reason; every refusal and its HTTP status is one row in `REFUSALS`.'],
  ['Database location', 'src/storage.ts', '`DbLocation`: `default`, `pending` (moved, old copy not yet removed), `settled`, `pinned` (set by `GAMEPLAN_DB`; a move is refused).'],
  ['Engine supervisor', 'src-tauri/src/engine.rs', '`Phase`: idle, starting, running, backoff, stopping, dead. `Phase::may_become` is the only list of legal moves; each move is written to `engine.log`.'],
  ['Shared MCP token', 'src/mcp/tokens.ts', '`LegacyState`: absent, unused, active, revoked, retired. Deleting it retires it; only rotating brings one back.'],
  ['Notice delivery', 'src/notify.ts', '`deliverNotice` answers sent, duplicate or undelivered. The desk from `startNotices` holds review and approval notices nobody heard (`held`) and sends them when a window listens, unless they stopped mattering.'],
  ['MCP session', 'src/mcp/gate.ts', '`sessionEnd`: live, or ended as idle (six hours) or revoked. `sessionRefusal` is the one check a request with a session passes.'],
  ['Maintenance job', 'src/maintenance.ts', '`JobRun`: never, done, failed. A failed job is due again on the next hourly tick, three tries a day.'],
  ['Global shortcut', 'src-tauri/src/hotkeys.rs', '`Hotkey`: off, bound, taken, invalid. A taken shortcut is tried again each time the main window is shown.'],
  ['Shell settings mirror', 'src-tauri/src/commands.rs', 'Read from the engine at start and after every unsupervised engine start; a read that fails is retried five times (`mirror_retry`).'],
  ['Window reload', 'src-tauri/src/engine.rs', 'A window opened while the engine is not running is marked stale and reloaded when the engine is ready (`reload_after_ready`).'],
  ['App presence', 'src-tauri/src/windows.rs', '`Presence`: window, menu bar, dock only. The Dock icon is dropped only while the menu bar icon is there to reopen the app.'],
  ['Timeline gesture', 'ui/src/timeline/useBarDrag.ts', '`Gesture`: idle, armed, dragging, linking. One gesture at a time; Escape belongs to the gesture while dragging or linking.'],
  ['To-do row mode', 'ui/src/pane/rowMode.ts', '`RowMode`: idle, renaming, linking. A mode whose row is gone reads as idle.'],
  ['Row drag', 'ui/src/pane/useRowDrag.ts', '`DragPhase`: idle, pressed, pointer, keyboard.'],
  ['Edit-task save', 'ui/src/lib/taskSave.ts', '`SavePhase`: editing, saving. To-dos created by a save that then failed are adopted with their ids (`adoptTodos`).'],
  ['Tooltip', 'ui/src/ui/Tooltip.tsx', '`TipPhase`: idle, waiting, open.'],
  ['Live connection', 'ui/src/api/live.ts', '`LiveStatus`: connecting, open, reconnecting, waiting, stopped. Read it with `useLiveStatus`.'],
  ['Field draft', 'ui/src/lib/draft.ts', '`DraftStatus`: clean, dirty, saving.'],
  ['Quick search', 'ui/src/search/QuickSearch.tsx', '`SearchMode`: button, dropdown, page.'],
  ['Toast', 'ui/src/ui/toast.ts', '`ToastLife`: running, held (stack hovered), leaving.'],
  ['Remove with Undo', 'ui/src/ui/pendingRemoval.ts', 'shown, pending (hidden, Undo toast up), then removed or shown again. Shared by to-dos, links and log entries.'],
];

function table(m: AnyMachine): string {
  const head = `| state | ${m.events.map((e) => `\`${e}\``).join(' | ')} |`;
  const rule = `|---|${m.events.map(() => '---').join('|')}|`;
  const rows = m.states.map((s) => `| \`${s}\` | ${m.events.map((e) => m.next(s, e) ?? '·').join(' | ')} |`);
  return [head, rule, ...rows].join('\n');
}

export function render(): string {
  const out = [
    '# State machines',
    '',
    'Generated by `npm run docs:machines` from the transition tables in the code. Do not edit by hand; a test fails when this file is out of date.',
    '',
    'Anything with more than two states that moves on events is written as an explicit machine:',
    '',
    '- **A lifecycle stored in the database** is a table made with `defineMachine` (`src/domain/machine.ts`). Callers ask `next(state, event)` and get the new state or `null`; they never compare status strings to decide a move.',
    '- **State with data, in the UI or the shell,** is one tagged union (`kind` in TypeScript, an `enum` in Rust) held in one place, with the legal moves in one function.',
    '- A cell marked `·` below means the event does nothing in that state.',
    '',
  ];
  for (const t of TABLES) {
    const title = t.machine.name[0]!.toUpperCase() + t.machine.name.slice(1);
    out.push(`## ${title}`, '', `Source: \`${t.source}\`. Starts as \`${t.machine.initial}\`.`, '', '```mermaid', toMermaid(t.machine), '```', '', table(t.machine), '', ...t.notes.map((n) => `- ${n}`), '');
  }
  out.push('## Other explicit machines', '', '| machine | source | states |', '|---|---|---|', ...OTHERS.map(([name, source, text]) => `| ${name} | \`${source}\` | ${text} |`), '');
  return out.join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(DOC_PATH, render());
