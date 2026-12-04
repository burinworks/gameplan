# Plan 3 — The app instance (Tauri shell) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gameplan becomes a real macOS app: `Gameplan.app` that starts at login, lives in the menu bar, runs the engine as a bundled sidecar, and shows the existing UI in a native vibrant window. It replaces the launchd agent.

**Architecture:** A Tauri v2 shell (Rust, `src-tauri/`) supervises the engine. The engine is compiled into a Node single-executable binary and bundled as a Tauri sidecar. The main window loads the engine's own URL (`http://127.0.0.1:<port>/`), so the UI, `/api` and `/events` stay same-origin and unchanged. The shell adds three things the browser can't do: a tray icon with a capture popover, login-item control, and a window that hides when closed while the engine keeps running. The UI learns it is inside Tauri through an injected `data-shell="tauri"` and talks to the shell through one small bridge module.

**Tech Stack:** Tauri 2 (Rust stable), `tauri-plugin-autostart`, `tauri-plugin-single-instance`, `tauri-plugin-positioner` (tray-relative placement), `tauri-plugin-shell` (sidecar), `tauri-plugin-dialog`; esbuild + Node 24 SEA (`postject`) for the engine binary; existing Node 24 / Hono / React 19 / Vite / Vitest / Playwright.

**Spec:** vault design note *Gameplan — design* (Architecture, Menu bar menu, App settings) + repo `docs/ui/screens.md` (Menu bar menu line) + `docs/ui/ui-tokens.md` (vibrancy rule). The relevant lines are copied into Global Constraints below, so this plan stands alone.

**Starts after:** Plan 2.1 (QA round 1) is merged to `main`. Branch: `plan-3-app` from `main`.

## Global Constraints

- Tray app; starts at login; **closing the window hides it, the engine keeps running**.
- The engine ships as a **Node single-executable sidecar** inside the app; it replaces `scripts/install-launchd.sh`.
- Engine stays the only DB writer; listens on `127.0.0.1` only; port comes from the `port` setting (default 4747), `GAMEPLAN_PORT` overrides.
- DB stays at `~/Library/Application Support/Gameplan/gameplan.db` (same file the launchd engine used — no migration of data).
- **Menu bar menu:** capture field at the top (Enter → Inbox, field clears, menu stays open for the next item), My plan (≤3 rows → open the task), Needs review (count), Open Gameplan, Settings…, Quit. **No global shortcut.**
- Settings `open_at_login` (default on) and `menu_bar_icon` (default on) already exist in the engine and App settings; the shell must obey them.
- **Vibrancy:** native vibrancy for the window; CSS `backdrop-filter` only for sheets/menus. `prefers-reduced-transparency` → solid (already in `base.css`).
- Traffic lights overlay the sidebar (`sidebar.css` already reserves the gap under `html[data-shell='tauri']`). Window min size 1080×680, default 1440×900.
- Content rules: sentence case, no subtitles, `…` only on "Settings…".
- macOS only (Apple silicon, `aarch64-apple-darwin`). Personal build: ad-hoc signed, not notarized. No auto-updater.
- MCP stays agent-agnostic and unchanged; agents keep using `http://127.0.0.1:<port>/mcp` with the token.

## Calls made in this plan (Claude's defaults — change if wrong)

1. **Window loads the engine URL**, not bundled files. Keeps one UI build and same-origin `/api` + SSE; no CORS, no second copy of the UI.
2. **The app only runs its own engine** (Alex, 2026-11-30). If another Gameplan engine is already running on the same data (the old launchd agent, `npm run dev`, a dev build), the app shows an alert and quits; it never uses or stops someone else's engine.
3. **Dock icon only while the main window is open** (activation policy Regular ↔ Accessory). With the window closed Gameplan is just the menu bar icon.
4. **⌘Q and tray "Quit" quit the app and stop its engine.** The red close button only hides.
5. **Menu bar icon off** → no tray icon; opening Gameplan from Finder/Spotlight/Dock re-shows the window (single instance).
6. The tray menu is a **small webview popover** (route `/menubar`), because a native NSMenu can't hold a text field. Alex tests it after the build; if it feels bad, fall back to a native menu without the capture field (follow-up, not in this plan).

## Review Focus

1. **Port taken by something that isn't Gameplan** → the shell shows one native dialog naming the port and the fix (change the `port` setting or free the port) and quits; it never loops restarting. Test in Task 4.
2. **Engine crashes while the app runs** → the shell restarts it with backoff (1s, 2s, 4s… max 30s); after 5 failures in 2 minutes it stops and shows the dialog with the last stderr lines. The UI's existing "Gameplan engine isn't running" bar covers the gap. Test in Task 4.
3. **Stale `engine.json` after a crash or power loss** (its pid is dead) → not a conflict; the app starts its own engine and the file is overwritten. Only a live pid that answers `/api/info` triggers the "already running" alert. Test in Task 4.
4. **Capture with empty/whitespace text or while the engine is down** → nothing is sent for empty text; a network error shows inline under the field and keeps the typed text. Test in Task 6.
5. **Toggling "Open at login" / "Menu bar icon" outside Tauri** (plain browser at `127.0.0.1:4747`) → the setting saves as today, the bridge calls are no-ops, nothing throws. Test in Task 5.

---

## File structure

```
src/server/runtime.ts            # NEW engine.json write/remove + ready line
src/server/main.ts               # MODIFY call runtime on listen/shutdown
scripts/build-engine.mjs         # NEW esbuild → CJS → SEA binary
scripts/smoke-engine.sh          # NEW run binary on temp DB, curl /api/info
src-tauri/                       # NEW Tauri app
  Cargo.toml, build.rs, tauri.conf.json, capabilities/default.json, icons/
  src/main.rs                    # entry: plugins, setup, run loop
  src/engine.rs                  # discovery, spawn, supervise (pure fns tested)
  src/windows.rs                 # main window + popover creation, show/hide, policy
  src/tray.rs                    # tray icon, click → popover
  src/commands.rs                # invoke handlers for the UI bridge
ui/src/shell/native.ts           # NEW bridge (no-op outside Tauri)
ui/src/screens/menubar/          # NEW MenuBar.tsx + menubar.css
ui/src/app/routes.ts, App.tsx    # MODIFY /menubar route renders without sidebar
ui/src/screens/settings/AppSettings.tsx  # MODIFY toggles also call the bridge
package.json                     # MODIFY scripts app:dev, app:build, engine:build
README.md, docs/ui/screens.md    # MODIFY install + menu bar as built
```

---

### Task 1: Engine runtime handshake

The shell needs to find a running engine and know when a spawned one is ready.

**Files:**
- Create: `src/server/runtime.ts`
- Modify: `src/server/main.ts` (listen callback, `shutdown`), `src/server/app.ts` (`/api/info` adds `pid`)
- Test: `test/server/runtime.test.ts`

**Interfaces:**
- Produces: `runtimePath(dbPath: string): string` → `<dirname(dbPath)>/engine.json`
- Produces: `writeRuntime(path: string, info: RuntimeInfo): void`, `removeRuntime(path: string, pid: number): void` (removes only if the file's pid matches — a second engine must not delete the first one's file)
- Produces: `interface RuntimeInfo { port: number; pid: number; version: string; startedAt: string }`
- Produces: `readyLine(info: RuntimeInfo): string` → `GAMEPLAN_READY {"port":4747,"pid":123,"version":"0.1.0","startedAt":"…"}` (one line on stdout, after listen succeeds)
- Produces: `GET /api/info` gains `pid: number` (existing fields unchanged)

- [ ] **Step 1: Write the failing tests**

```ts
test('runtimePath sits next to the DB', () =>
  expect(runtimePath('/x/Gameplan/gameplan.db')).toBe('/x/Gameplan/engine.json'));
test('writeRuntime then read back', () => { writeRuntime(p, info); expect(JSON.parse(readFileSync(p,'utf8'))).toEqual(info); });
test('removeRuntime ignores a file owned by another pid', () => { writeRuntime(p, { ...info, pid: 999 }); removeRuntime(p, 123); expect(existsSync(p)).toBe(true); });
test('removeRuntime deletes its own file', () => { writeRuntime(p, info); removeRuntime(p, info.pid); expect(existsSync(p)).toBe(false); });
test('readyLine is one parseable line', () => {
  const l = readyLine(info); expect(l.startsWith('GAMEPLAN_READY ')).toBe(true); expect(l.includes('\n')).toBe(false);
  expect(JSON.parse(l.slice(15))).toEqual(info);
});
test('GET /api/info includes pid', async () => expect((await get('/api/info')).pid).toBe(process.pid));
```

- [ ] **Step 2: Run** `npx vitest run test/server/runtime.test.ts` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `runtime.ts`; in `main.ts` write the file and `console.log(readyLine(...))` inside the `serve` listen callback; call `removeRuntime` in `shutdown`. Writes are atomic (write `engine.json.tmp`, rename).
- [ ] **Step 4: Run** `npm test` — Expected: all PASS.
- [ ] **Step 5: Commit** `feat(engine): engine.json and ready line so a shell can find the engine`

---

### Task 2: Engine as a single executable

**Files:**
- Create: `scripts/build-engine.mjs`, `scripts/smoke-engine.sh`, `sea-config.json`
- Modify: `package.json` (`"engine:build": "node scripts/build-engine.mjs"`, devDeps `esbuild`, `postject`), `src/server/main.ts` (version fallback reads an injected `__GAMEPLAN_VERSION__`), `.gitignore` (`src-tauri/binaries/`)

**Interfaces:**
- Produces: `src-tauri/binaries/gameplan-engine-aarch64-apple-darwin` (Tauri sidecar naming: `<name>-<target-triple>`)
- Consumes: env `GAMEPLAN_UI` (absolute path to the built UI dir — the shell passes the bundled resource path), `GAMEPLAN_DB`, `GAMEPLAN_PORT`

Build steps in `build-engine.mjs`, in order:
1. `npm run build` (UI into `dist/ui`).
2. esbuild `src/server/main.ts` → `dist/engine/engine.cjs`: `bundle: true, platform: 'node', format: 'cjs', target: 'node24'`, `define: { __GAMEPLAN_VERSION__: JSON.stringify(pkg.version) }`, `external: ['node:*']`. CJS because Node 24 SEA runs a CommonJS main; `import.meta.url` uses in `main.ts` must be replaced by the injected version + `GAMEPLAN_UI` (no file-relative lookups in the binary).
3. `node --experimental-sea-config sea-config.json` (`{ "main": "dist/engine/engine.cjs", "output": "dist/engine/sea-prep.blob", "disableExperimentalSEAWarning": true }`).
4. Copy `process.execPath` → target path, `codesign --remove-signature`, `npx postject <bin> NODE_SEA_BLOB dist/engine/sea-prep.blob --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2 --macho-segment-name NODE_SEA`, `codesign --sign - <bin>`.

- [ ] **Step 1: Write the smoke test** `scripts/smoke-engine.sh`: makes a temp dir, runs the binary with `GAMEPLAN_DB=$tmp/g.db GAMEPLAN_PORT=4799 GAMEPLAN_UI=$PWD/dist/ui`, waits ≤10s for a `GAMEPLAN_READY` line, then asserts: `curl -s 127.0.0.1:4799/api/info` has `"version":"<package version>"`; `curl -s 127.0.0.1:4799/` contains `<div id="root">`; `$tmp/engine.json` exists; after `kill -TERM`, `engine.json` is gone and exit code is 0.
- [ ] **Step 2: Run** `bash scripts/smoke-engine.sh` — Expected: FAIL (binary missing).
- [ ] **Step 3: Implement** `build-engine.mjs` as above.
- [ ] **Step 4: Run** `npm run engine:build && bash scripts/smoke-engine.sh` — Expected: `smoke ok`. Also `npm test` still passes (dev path via tsx unchanged).
- [ ] **Step 5: Commit** `build(engine): single-executable engine binary for the app`

---

### Task 3: Tauri shell and main window

**Files:**
- Create: `src-tauri/` (via `npm create tauri-app` is **not** used — hand-write the minimal crate), `Cargo.toml`, `build.rs`, `tauri.conf.json`, `capabilities/default.json`, `icons/` (generate with `npx tauri icon` from a 1024px PNG; tray template icon `icons/tray-template.png` 18pt @1x/@2x, black on transparent), `src/main.rs`, `src/windows.rs`
- Modify: `package.json` (`"app:dev": "tauri dev"`, `"app:build": "npm run engine:build && tauri build"`, devDep `@tauri-apps/cli@2`)

Rust stable (aarch64-apple-darwin) and the Xcode Command Line Tools are already installed.

**Interfaces:**
- Produces: `windows::show_main(app: &AppHandle, path: Option<&str>)` — creates or shows the `main` window, optionally navigates the UI to `path` (emits `gp://navigate` with the path), sets activation policy Regular, focuses.
- Produces: `windows::hide_main(app)` — hides, sets activation policy Accessory.
- Produces: `windows::engine_url(port: u16) -> String` → `http://127.0.0.1:{port}/`

`tauri.conf.json` decisions:
- `identifier`: `dev.gameplan.app`; `productName`: `Gameplan`; `app.macOSPrivateApi: true` (transparent window).
- No windows in config — both windows are created in code once the engine port is known.
- `bundle.externalBin: ["binaries/gameplan-engine"]`; `bundle.resources: { "../dist/ui": "ui" }`; `bundle.targets: ["app", "dmg"]`; `bundle.macOS.signingIdentity: "-"`.
- `build.frontendDist`: `"../dist/ui"` (required by Tauri; unused at runtime because windows load the engine URL); `build.devUrl`: none.
- Capability `default.json`: windows `main`, `menubar`; `remote.urls: ["http://127.0.0.1:*"]` so the engine-served page may call the shell's commands; permissions `core:default`, `core:event:default`, `autostart:default`, `positioner:default`.

Main window: label `main`, url `engine_url(port)`, 1440×900, min 1080×680, `title_bar_style(Overlay)`, `hidden_title(true)`, `transparent(true)`, `effects` = `Sidebar` material, state `FollowsWindowActiveState`; initialization script `document.documentElement.dataset.shell='tauri'` (runs before the page's own scripts, overriding `index.html`'s `web`). `on_window_event` `CloseRequested` → `api.prevent_close()` + `hide_main`. App menu keeps the standard Edit menu (copy/paste in fields) and ⌘Q → `app.exit(0)` path (Task 4 stops the engine there).

- [ ] **Step 1: Write a Rust test** in `windows.rs`: `assert_eq!(engine_url(4747), "http://127.0.0.1:4747/")`.
- [ ] **Step 2: Run** `cd src-tauri && cargo test` — Expected: FAIL to compile (no fn).
- [ ] **Step 3: Implement** crate + config + `main.rs` that, for now, opens the main window at port 4747 (engine started by hand with `npm run dev`).
- [ ] **Step 4: Verify** `cargo test` PASS; `npm run dev` in one terminal, `npm run app:dev` in another → window shows the app with vibrancy behind the sidebar, traffic lights in the reserved gap, close button hides it, ⌘Q quits.
- [ ] **Step 5: Commit** `feat(app): Tauri shell with a vibrant main window on the engine URL`

---

### Task 4: Engine supervisor (own engine only)

**Files:**
- Create: `src-tauri/src/engine.rs`
- Modify: `src-tauri/src/main.rs` (setup: `engine::start` before creating windows; exit hook: `engine::stop`)

**Interfaces:**
- Produces (pure, unit-tested):
  - `parse_ready(line: &str) -> Option<RuntimeInfo>` — `None` unless the line starts with `GAMEPLAN_READY `
  - `struct RuntimeInfo { port: u16, pid: u32, version: String, started_at: String }` (serde, camelCase — matches Task 1's JSON)
  - `next_backoff(failures: u32) -> Option<Duration>` — 1,2,4,8,16,30,30… s; `None` once 5 failures fall inside a 2-minute window (caller passes the count within that window)
  - `conflict_message(other: &RuntimeInfo, launchd: bool) -> String` → `Another Gameplan engine is already running (version {version}, port {port}, process {pid}). Quit it, then open Gameplan again.` When `launchd` is true (the caller found `gui/<uid>/dev.gameplan.server` loaded via `launchctl print`), append: ` It's the old launchd agent: run scripts/install-launchd.sh --uninstall.`
  - `port_error(stderr_tail: &str, port: u16) -> Option<String>` — maps the engine's "port is already in use" message to the dialog text: `Gameplan can't start: port {port} is in use by another app. Change the port in Settings › Agents & MCP, or quit the app using it.`
- Produces (effectful): `engine::start(app: &AppHandle) -> Result<EngineHandle, String>`; `EngineHandle { port: u16, pid: u32 }`; `engine::stop(app)` — SIGTERM the child, wait ≤5s, then kill.

`start` algorithm:
1. Read `~/Library/Application Support/Gameplan/engine.json`. If present, its pid is alive, and `GET http://127.0.0.1:{port}/api/info` answers within 500ms with that `pid` → native alert with `conflict_message`, button `Quit`, then `app.exit(1)`. Nothing is spawned, no window opens. Also a conflict, checked even without `engine.json` (an engine built before Task 1 never writes it): the launchd agent `gui/<uid>/dev.gameplan.server` is loaded → alert with `launchd: true` (version/port/pid from `GET http://127.0.0.1:4747/api/info` when it answers, else `unknown`).
2. Else spawn the sidecar `gameplan-engine` with env `GAMEPLAN_UI=<resource_dir>/ui`; read stdout lines until `parse_ready` succeeds (timeout 15s); port from the line.
3. On child exit: keep the last 20 stderr lines; if `port_error` matches → dialog + `app.exit(1)`; else wait `next_backoff` and respawn; on `None` → dialog `Gameplan's engine keeps stopping.` + the stderr tail, then `app.exit(1)`.
4. After a respawn on a new port (setting changed + restart), navigate both windows to the new `engine_url`.
5. Append the child's stdout/stderr to `~/Library/Logs/Gameplan/engine.log` (create the folder; no rotation in v1).

- [ ] **Step 1: Write failing Rust tests**

```rust
#[test] fn ready_line_parses() { let r = parse_ready(r#"GAMEPLAN_READY {"port":4747,"pid":9,"version":"0.1.0","startedAt":"t"}"#).unwrap(); assert_eq!(r.port, 4747); }
#[test] fn other_lines_ignored() { assert!(parse_ready("gameplan listening on http://127.0.0.1:4747").is_none()); }
#[test] fn backoff_grows_then_caps() { assert_eq!(next_backoff(1), Some(Duration::from_secs(1))); assert_eq!(next_backoff(4), Some(Duration::from_secs(8))); }
#[test] fn backoff_gives_up_after_five() { assert_eq!(next_backoff(5), None); }
#[test] fn port_in_use_maps_to_dialog() { assert!(port_error("gameplan cannot listen on 127.0.0.1:4747: the port is already in use.", 4747).unwrap().contains("port 4747 is in use")); }
#[test] fn conflict_names_version_port_pid() { let m = conflict_message(&info("0.0.9", 4747, 42), false); assert!(m.contains("0.0.9") && m.contains("4747") && m.contains("42")); assert!(!m.contains("launchd")); }
#[test] fn conflict_mentions_launchd_uninstall_when_agent_loaded() { assert!(conflict_message(&info("0.1.0", 4747, 42), true).contains("install-launchd.sh --uninstall")); }
#[test] fn other_errors_are_not_port_errors() { assert!(port_error("SyntaxError", 4747).is_none()); }
```

- [ ] **Step 2: Run** `cargo test` — Expected: FAIL.
- [ ] **Step 3: Implement** `engine.rs`; wire into `main.rs` (`RunEvent::ExitRequested`/`Exit` → `engine::stop`).
- [ ] **Step 4: Verify** `cargo test` PASS, then by hand with `npm run app:build` output (`src-tauri/target/release/bundle/macos/Gameplan.app`):
  - no engine running → app spawns one; `engine.json` appears; ⌘Q → engine gone, `engine.json` gone.
  - `npm run dev` already running on the default DB → one alert naming its version, port and pid; app quits; the dev engine keeps running.
  - old launchd agent loaded (`scripts/install-launchd.sh` from `main`) → alert includes the uninstall command; app quits.
  - `engine.json` left with a dead pid (`kill -9` the engine, then quit the app with the file still there) → next launch starts normally.
  - `nc -l 4747` holding the port, no engine.json → one dialog naming port 4747, app quits.
  - `kill -9 <engine pid>` → "engine isn't running" bar for ~1s, then the app recovers by itself.
- [ ] **Step 5: Commit** `feat(app): run and supervise the app's own engine`

---

### Task 5: UI ↔ shell bridge, login item, menu bar setting

**Files:**
- Create: `ui/src/shell/native.ts`, `src-tauri/src/commands.rs`
- Modify: `ui/src/screens/settings/AppSettings.tsx` (after a successful save of `open_at_login` / `menu_bar_icon`, call the bridge), `ui/src/app/App.tsx` (listen for `gp://navigate`), `src-tauri/src/main.rs` (register commands; on startup reconcile from `GET /api/settings`)
- Test: `ui/src/shell/native.test.ts`, extend `ui/src/screens/settings/AppSettings.test.tsx`

**Interfaces:**
- Produces (UI, all safe outside Tauri — resolve to `undefined`, never throw):
  - `isTauri(): boolean` — `document.documentElement.dataset.shell === 'tauri' && '__TAURI_INTERNALS__' in window`
  - `native.openMain(path?: string): Promise<void>`
  - `native.setLoginItem(on: boolean): Promise<void>`
  - `native.setMenuBarIcon(on: boolean): Promise<void>`
  - `native.hidePopover(): Promise<void>`
  - `native.quit(): Promise<void>`
  - `onNavigate(cb: (path: string) => void): () => void`
- Uses `@tauri-apps/api` (`invoke`, `listen`) imported dynamically so the web build doesn't pay for it when not in Tauri.
- Produces (Rust commands): `open_main(path: Option<String>)`, `set_login_item(on: bool)` (autostart plugin enable/disable), `set_menu_bar_icon(on: bool)` (create/remove tray), `hide_popover()`, `quit()` (same path as ⌘Q).
- Startup reconcile: shell reads `open_at_login` and `menu_bar_icon` from `/api/settings` and applies both, so a value changed from a plain browser tab takes effect on next launch.

- [ ] **Step 1: Write failing tests**

```ts
test('outside Tauri every bridge call resolves and does nothing', async () => {
  document.documentElement.dataset.shell = 'web';
  await expect(native.setLoginItem(true)).resolves.toBeUndefined();
  await expect(native.openMain('/p/x')).resolves.toBeUndefined();
});
test('in Tauri setLoginItem invokes set_login_item', async () => {
  mockTauri(); await native.setLoginItem(false);
  expect(invoke).toHaveBeenCalledWith('set_login_item', { on: false });
});
test('toggling Open at login saves the setting then calls the bridge', async () => {
  // AppSettings: click toggle → PATCH /api/settings {open_at_login:false} → native.setLoginItem(false)
});
test('a failed save does not call the bridge', async () => { /* PATCH 400 → setLoginItem not called */ });
```

- [ ] **Step 2: Run** `npx vitest run ui/src/shell ui/src/screens/settings` — Expected: FAIL.
- [ ] **Step 3: Implement** bridge, commands, reconcile, navigate listener (`setLocation(path)` from wouter).
- [ ] **Step 4: Run** `npm test && npm run typecheck` — PASS. By hand in the app: Open at login off → System Settings › General › Login Items no longer lists Gameplan; on → listed again.
- [ ] **Step 5: Commit** `feat(app): login item and menu bar icon follow App settings`

---

### Task 6: Menu bar icon and popover

**Files:**
- Create: `ui/src/screens/menubar/MenuBar.tsx`, `ui/src/screens/menubar/menubar.css`, `src-tauri/src/tray.rs`
- Modify: `ui/src/app/routes.ts` + `App.tsx` (`/menubar` renders `MenuBar` alone: no sidebar, no window chrome, transparent body), `src-tauri/src/windows.rs` (popover window)
- Test: `ui/src/screens/menubar/MenuBar.test.tsx`, `e2e/menubar.spec.ts`

**Layout (from the design; tokens from `docs/ui/ui-tokens.md`):** 320px wide, height fits content, radius 16, `menu` material (`blur(30px)`), window shadow. Top to bottom:
1. Capture field, placeholder `Capture to Inbox…`. Autofocus when shown.
2. Section `My plan`: up to 3 rows from `GET /api/home` day plan (task title, its "when" in `text2`). Empty → one muted row `No plan for today`. Row click → `native.openMain(paths.task(slug, id))` (`/p/<slug>/timeline?task=<id>`, from `ui/src/app/routes.ts`; the home payload carries the project slug) + `hidePopover`.
3. Row `Needs review` with the count badge (hidden when 0) → `openMain(paths.home)` (Home shows the Needs review column).
4. Divider. `Open Gameplan` → `openMain()`. `Settings…` → `openMain(paths.settings)`. `Quit` → `native.quit()`.
Keyboard: `↑↓` move through rows, `Enter` activates, `Esc` → `hidePopover`.

**Popover window (Rust):** label `menubar`, url `engine_url(port) + "menubar"`, 320×360, `decorations(false)`, `transparent(true)`, `resizable(false)`, `skip_taskbar(true)`, `always_on_top(true)`, `visible(false)`, same init script as main. Tray left-click → position with positioner `TrayBottomCenter`, show, focus; click again → hide. `WindowEvent::Focused(false)` → hide. Created once, reused (keeps the query cache warm; SSE keeps counts live).

**Tray (Rust):** `TrayIconBuilder` with `icons/tray-template.png`, `icon_as_template(true)`, no native menu on left-click; right-click shows a native menu with `Open Gameplan` and `Quit` (fallback when the webview is slow). Created only when `menu_bar_icon` is on.

- [ ] **Step 1: Write failing tests** (MenuBar with a mocked API + mocked `native`)

```ts
test('Enter captures to the inbox, clears the field, keeps focus', async () => {
  type('Call the bank{Enter}'); expect(post).toHaveBeenCalledWith('/api/inbox', { text: 'Call the bank' });
  expect(field).toHaveValue(''); expect(field).toHaveFocus();
});
test('blank text sends nothing', async () => { type('   {Enter}'); expect(post).not.toHaveBeenCalled(); });
test('network error keeps the text and shows the error under the field', async () => {
  postFails('network'); type('Idea{Enter}'); expect(field).toHaveValue('Idea'); expect(screen.getByRole('alert')).toBeVisible();
});
test('shows at most 3 plan rows; clicking one opens the task in the main window', async () => {
  homeWithPlan(3); click('Write intro'); expect(native.openMain).toHaveBeenCalledWith('/p/site/timeline?task=t1'); expect(native.hidePopover).toHaveBeenCalled();
});
test('Needs review count hidden at 0, shown at 2', ...);
test('Settings… opens settings; Quit calls native.quit', ...);
test('Esc hides the popover', ...);
```

`e2e/menubar.spec.ts` (Playwright against the engine in a browser, bridge no-ops): open `/menubar`, capture `From e2e`, then `/` Inbox lists `From e2e`.

- [ ] **Step 2: Run** `npx vitest run ui/src/screens/menubar` — Expected: FAIL.
- [ ] **Step 3: Implement** `MenuBar`, route, tray, popover window.
- [ ] **Step 4: Run** `npm test && npm run e2e` — PASS. By hand in the app: click tray → popover under the icon; type two captures in a row without the popover closing; click outside → hides; right-click → native menu.
- [ ] **Step 5: Commit** `feat(app): menu bar icon with capture, my plan and needs review`

---

### Task 7: Package, install, retire launchd, docs

**Files:**
- Modify: `README.md` (Install: `npm run app:build`, drag `Gameplan.app` from the dmg to /Applications, first launch: right-click → Open because it's ad-hoc signed; **Upgrading from the launchd agent:** run `scripts/install-launchd.sh --uninstall` first, otherwise the app shows the "already running" alert; **developing while the app runs:** start `npm run dev` with `GAMEPLAN_DB` and `GAMEPLAN_PORT` pointing at a test DB and another port), `scripts/install-launchd.sh` (header: deprecated, use the app; kept for headless use), `docs/ui/screens.md` (Menu bar menu: built as described; window behaviour: close hides, Dock icon only while open, ⌘Q quits), `docs/agent-instructions.md` only if the endpoint text mentions launchd
- Create: `docs/app.md` — short: how the shell finds the engine (engine.json, ready line), why it refuses to start next to another engine, restart policy, where logs go (`~/Library/Logs/Gameplan/engine.log` — the shell appends the sidecar's stdout/stderr there)

- [ ] **Step 1: Run** `npm run app:build` — Expected: `src-tauri/target/release/bundle/dmg/Gameplan_0.1.0_aarch64.dmg` and `.app` exist; `codesign -dv Gameplan.app` shows `Signature=adhoc`; the bundled sidecar runs (`Gameplan.app/Contents/MacOS/gameplan-engine` with smoke env → ready line).
- [ ] **Step 2: Manual acceptance** (fresh install in /Applications, launchd agent uninstalled):
  1. Launch → window opens with existing data (same DB), MCP still answers for an agent at `/mcp` with the existing token.
  2. Close window → Dock icon goes, menu bar icon stays, `curl 127.0.0.1:4747/api/info` still answers.
  3. Log out/in → Gameplan running in the menu bar, window not shown.
  4. Menu bar icon off in Settings → icon disappears; open Gameplan from Spotlight → window shows (no second instance).
  5. ⌘Q → engine stops, `engine.json` removed.
- [ ] **Step 3: Update docs** listed above.
- [ ] **Step 4: Run** `npm test && npm run typecheck && cd src-tauri && cargo test && cargo clippy -- -D warnings` — all PASS.
- [ ] **Step 5: Commit** `docs(app): install the app, retire the launchd agent`
