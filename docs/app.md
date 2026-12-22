# The app and its engine

Gameplan.app is a Tauri shell (`src-tauri/`) around the same engine `npm run dev` runs. The engine is built into one executable (`npm run engine:build`: esbuild bundle with the version and migrations inlined, injected into a copy of Node) and ships inside the app as a sidecar. The windows load the engine's own URL, `http://127.0.0.1:<port>/`, so the UI, `/api`, `/events` and `/mcp` are the same as in a browser.

## Finding the engine

When an engine is listening it writes `engine.json` next to the database (`{"port","pid","version","startedAt"}`, written atomically) and prints one line on stdout:

```
GAMEPLAN_READY {"port":4747,"pid":123,"version":"0.1.0","startedAt":"…"}
```

On shutdown it removes `engine.json` if the file is still its own. `GET /api/info` also reports `pid`.

## One engine per database

The app only runs its own engine. Before starting it checks:

- `engine.json` exists, its pid is alive and `GET /api/info` on its port answers with that pid → another engine owns the data. The app shows "Another Gameplan engine is already running (version, port, process)…" and quits. It never uses or stops that engine.
- The old launchd agent (`dev.gameplan.server`) is loaded → same alert, plus the command to remove it.

A stale `engine.json` (dead pid, or a pid that doesn't answer) is not a conflict: the app starts its engine and the file is overwritten.

## Restarts

If the engine stops while the app runs, the app restarts it after 1, 2, 4 and 8 seconds. The 5th stop within 2 minutes ends it: the app shows "Gameplan's engine keeps stopping." with the first lines of the reason and the log path, then quits. If the engine fails before it is ready the first time, there is no retry: the same alert shows at once. A port already in use is never retried: one alert names the port and says to quit the app using it (for a custom port, also how to start once on 4747 to change it back). The UI's "Gameplan engine isn't running" bar covers the gap during a restart.

⌘Q (or Quit in the menu bar) sends the engine SIGTERM, waits up to 5 seconds, then kills it. The app starts the engine with `GAMEPLAN_STDIN_LIFELINE=1` and holds its stdin, so if the app is force-quit or crashes the engine exits too instead of running on its own.

## First launch

At start the engine checks the database once: with `onboarded_at` set it does nothing; with a project of your own and no `onboarded_at` (an install from before the intro) it sets `onboarded_at`; otherwise it creates the demo project if there are no projects at all (`GAMEPLAN_DEMO=0` skips that) and `GET /api/onboarding` answers `showIntro: true`. On a new database it also stores the Mac's time zone.

The app asks `GET /api/onboarding` before opening a window. When `showIntro` is true and the launch was not at login it opens the main window at `/intro` in macOS full screen; a wrong or missing answer opens the main window as usual. The intro ends with the `finish_intro` command: the window loads the given path and leaves full screen, back at its normal size. Help › Show Intro runs `show_intro`, which takes the main window to `/intro` in full screen.

`GET /api/onboarding` → `{ showIntro, demoExists, demoSlug }`. `POST /api/demo` adds the demo (409 if it exists), `DELETE /api/demo` removes it (404 if none). Agents can't add or remove it and can't set `onboarded_at`; MCP `list_projects` marks it `demo: true`.

## Settings the app applies

`open_at_login` (a LaunchAgent the app installs, started with `--at-login` so the window stays hidden) and `menu_bar_icon` are applied when you change them in Settings and again at every launch, so a change made from a browser tab takes effect next time the app starts. If the settings can't be read at launch, nothing is changed (the menu bar icon is shown so the app stays reachable).

## Links

Links the UI opens in a new tab (attached PRs, commits, docs) open in the default browser; only `http`, `https` and `mailto` links leave the app.

## Logs

The engine's stdout and stderr, and the app's own notes (`[shell] …`), are appended to `~/Library/Logs/Gameplan/engine.log`. There is no rotation yet.

## Development

- `GAMEPLAN_DB` and `GAMEPLAN_PORT` are passed through to the engine, and `engine.json` is looked for next to `GAMEPLAN_DB`, so a debug build can run on a test database.
- Debug builds don't touch the login item unless `GAMEPLAN_LOGIN_ITEM=1` is set.
- `bash scripts/smoke-engine.sh` runs the engine binary on a temporary database and checks the ready line, `/api/info`, the UI and `engine.json` cleanup.
- Icons are drawn in `src-tauri/icons/src/*.svg`; `node scripts/make-icons.mjs` renders them.
- `npm run app:deliver` builds a fresh app, quits the running Gameplan with its own Quit and opens the new installer. It ejects a leftover Gameplan disk first (a mounted one makes the dmg build fail) and uses Quit rather than kill, so the engine stops cleanly and no alert is left on screen. It also stops a dev engine started from this repo (`npm run dev`), because it holds port 4747 and the app would refuse to start. Quitting the app (or the app crashing) stops the app's own engine. Every pull request ends with it, so the build to check by hand is ready to install.

## Opening attachments

A link or deliverable that is a web address opens in the default browser. One that is a file (`/…`, `~/…` or `file://…`) goes to the `open_file` command: images, PDFs, text, audio and video open in their default app; anything else, and any folder, is shown in Finder instead of being run. A missing file gives a toast. In a browser tab files can't be opened.
