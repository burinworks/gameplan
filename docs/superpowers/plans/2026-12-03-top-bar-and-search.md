# Round 2 · 1 — Top bar and search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The window can be dragged again; a top bar in the window frame holds search (icon → field with quick results) and an always-wide capture field; a `/search` results screen with type tabs, filters, sort and a task pane replaces the ⌘K palette.

**Architecture:** Engine first: a new `searchAll` over the same tables, exposed as `GET /api/search/results` and through MCP `search` filters, while `GET /api/search` stays compatible and gains optional fields. UI: a `.gp-content` column wraps a new `TopBar` and the existing card; capture logic moves into one hook shared by all four capture fields; quick search and the results screen are new components; the URL holds all results-screen state.

**Tech Stack:** Node 24 + `node:sqlite` + Hono + zod (engine/MCP); React 19 + TanStack Query + wouter (UI); Vitest (`test/` engine, `ui/test/` UI, jsdom); Playwright (`e2e/`); Tauri 2 capabilities + Rust unit tests (`src-tauri`).

**Spec:** `docs/superpowers/specs/2026-12-03-top-bar-and-search.md` — read it with this plan; section numbers below (§) point into it. Mockups: design canvas row "Round 2 · top bar + search" (v27).

**Branch:** `round-2-top-bar` from `main`.

## Global Constraints

- `--gp-topbar: 48px`; search field 340px open / 30px icon; capture field 380px; quick results popover 520px; results page size 50, `limit` max 200.
- Copy exactly as spec §8 (sentence case, curly quotes around the query, `…` single character).
- No global shortcuts. In-window: `mod+k` and `/` (when focus is not in a text field) open search.
- `GET /api/search?q=` response for existing callers keeps the same items in the same order (new fields are optional additions).
- MCP `search` with only `q` behaves as today.
- No DB migration.
- Motion: width transition uses `--gp-fast`; `prefers-reduced-motion` already zeroes it.
- `localStorage` access always in try/catch; missing storage must not break anything.
- Errors show as toasts (`toast({ kind: 'error', … })` from `ui/src/ui/toast.ts`).

## Review Focus

1. **Odd queries** — `%`, `_`, `"`, a 300-character string, Hebrew/RTL text: literal matching, no crash, RTL titles keep `dir="auto"`. Tests in Task 2 and Task 6.
2. **Stale URLs** — `/search?in=deleted-slug`, `task=` pointing at a deleted task, `type=bogus`: unknown project slug yields 0 results (no 400), missing task closes the pane, bad enum → 400 from the API but the screen shows the error toast and keeps the last results. Tests in Task 3 and Task 7.
3. **Typing fast in quick search** — responses arriving out of order must never show results for an older query under a newer one. Test in Task 5.
4. **Double Enter while a capture is in flight** — second Enter is ignored until the first resolves; nothing is captured twice. Test in Task 4.
5. **Data changes while the results screen is open** (an agent edits a task) — the list refreshes from SSE invalidation without dropping `task`, filters, or the highlighted row. Test in Task 6.

---

## File structure

```
src-tauri/capabilities/default.json        MODIFY  allow window dragging (main only)
src-tauri/src/windows.rs                    MODIFY  test that the permission is present
src/domain/search.ts                        MODIFY  SearchHit gains optional fields; search() gains perType/type
src/domain/search-all.ts                    NEW     searchAll(): filters, score, sort, counts
src/domain/search-params.ts                 NEW     parseSearchParams(URLSearchParams) -> SearchQuery
src/domain/types.ts                         MODIFY  SearchType, SearchQuery, SearchResult
src/server/app.ts                           MODIFY  /api/search params, /api/search/results
src/mcp/tools.ts                            MODIFY  search filters
ui/src/styles/tokens.css                    MODIFY  --gp-topbar
ui/src/app/app.css, App.tsx                 MODIFY  .gp-content column, TopBar, /search route, pane slug on /search
ui/src/shell/TopBar.tsx + top-bar.css       NEW     bar, drag regions, search control, capture control, Added note
ui/src/shell/Sidebar.tsx + sidebar.css      MODIFY  drag strip, no Search item
ui/src/lib/useCaptureField.ts               NEW     shared capture hook
ui/src/lib/recentSearches.ts                NEW     localStorage list of 4
ui/src/search/QuickSearch.tsx + .css        NEW     dropdown under the field
ui/src/search/SearchPalette.tsx, search.css DELETE
ui/src/screens/search/SearchScreen.tsx      NEW     results screen
ui/src/screens/search/SearchFilters.tsx     NEW     tabs, filter menus, chips, sort menu
ui/src/screens/search/ResultRow.tsx         NEW     row + type icon + match underline
ui/src/screens/search/search-screen.css     NEW
ui/src/app/routes.ts                        MODIFY  paths.search, parseSearchUrl, searchUrl
ui/src/api/hooks.ts                         MODIFY  useSearch options, useSearchResults
ui/src/pane/Pane.tsx, TaskPane.tsx          MODIFY  outsideProject → Open in timeline
ui/src/screens/{home,inbox,menubar}/*.tsx   MODIFY  use useCaptureField
```

---

### Task 1: The window can be dragged (spec §3.2)

Ships on its own; everything else builds on `main` after it.

**Files:**
- Modify: `src-tauri/capabilities/default.json`, `src-tauri/src/windows.rs` (test module), `ui/src/shell/Sidebar.tsx`, `ui/src/shell/sidebar.css`
- Test: `ui/test/shell.test.tsx` (extend), Rust test in `windows.rs`

**Interfaces:**
- Produces: sidebar top strip element `<div className="gp-sidebar__drag" data-tauri-drag-region />` (full sidebar width, height `var(--gp-topbar)`, absolutely positioned at the sidebar top so the existing traffic-light padding is unchanged).

- [ ] **Step 1: Write the failing tests**

```rust
#[test]
fn main_window_may_start_dragging() {
    let caps: serde_json::Value = serde_json::from_str(include_str!("../capabilities/default.json")).unwrap();
    let perms = caps["permissions"].as_array().unwrap();
    assert!(perms.iter().any(|p| p == "core:window:allow-start-dragging"));
}
```
```ts
it('sidebar top strip is a window drag region', () => {
  renderApp();
  expect(document.querySelector('.gp-sidebar__drag')).toHaveAttribute('data-tauri-drag-region');
});
```
- [ ] **Step 2: Run** `cd src-tauri && cargo test main_window_may_start_dragging` and `npx vitest run ui/test/shell.test.tsx` — Expected: both FAIL.
- [ ] **Step 3: Implement.** Add `"core:window:allow-start-dragging"` to `permissions`. The capability also lists the `menubar` window: split into two capability files if needed so only `main` gets the permission (`capabilities/main-drag.json` with `"windows": ["main"]`); then point the Rust test at that file. Add the drag strip to `Sidebar`.
- [ ] **Step 4: Verify** tests PASS; `npm run app:build`, open the app, drag by the sidebar top → window moves; double-click it → window zooms; drag in the menu bar popover → nothing moves.
- [ ] **Step 5: Commit** `fix(app): the window can be dragged by the sidebar top`

---

### Task 2: Engine — `searchAll` (spec §6.1, §6.2)

**Files:**
- Create: `src/domain/search-all.ts`
- Modify: `src/domain/types.ts`, `src/domain/search.ts` (export `TYPE_RANK`, `likePattern(q)`; extend `SearchHit`)
- Test: `test/search-all.test.ts`

**Interfaces:**
- Produces (types.ts, exact shapes from spec §6.1): `SearchType`, `SearchQuery`, `SearchResult`; `SearchHit` in `search.ts` gains the optional fields of §6.1 plus required `score: number`.
- Produces: `searchAll(db: DatabaseSync, query: SearchQuery, today: string, weekStart: 'mon' | 'sun'): SearchResult` in `search-all.ts`.
- Produces: `likePattern(q: string): string` (the existing escaping, moved out of `search()`).

Approach: one UNION query per type returning the raw fields (incl. task/milestone/project status, dates, priority, executor, archived flags, `updated_at`/`done_at`/`at`/`created_at`, description/url/ref match flags), then filter, score and sort in TypeScript. Score table, status mapping, `when` rules, sort keys and counts exactly as spec §6.2.

- [ ] **Step 1: Write the failing tests** (seed with `setup()` from `test/helpers.ts`)

```ts
it('scores exact > prefix > word-start > contains > description-only', () => {
  // tasks: 'Release', 'Release notes', 'Signed release', 'Prerelease', 'Docs' (description 'release day')
  expect(searchAll(db, { q: 'release', types: ['task'] }, today, 'mon').hits.map((h) => h.title))
    .toEqual(['Release', 'Release notes', 'Signed release', 'Prerelease', 'Docs']);
});
it.each([
  ['open', ['todo', 'doing']], ['review', ['review']], ['done', ['done', 'cancelled']],
])('task status %s matches %j', (f, statuses) => { /* one task per status; filter → exactly those */ });
it('to-dos and links inherit priority and done-by from their task', ...);
it('projects and inbox drop out when priority, done-by or dates are set', ...);
it('when=overdue excludes done; week respects week_start; range overlaps at both edges', ...);
it('archived projects: hidden, counted in archivedCount, shown with includeArchived', ...);
it('soft-deleted rows never match, even with includeArchived', ...);
it('counts ignore types; total follows types', () => {
  const r = searchAll(db, { q: 'release', types: ['todo'] }, today, 'mon');
  expect(r.counts.all).toBe(r.counts.task + r.counts.todo + r.counts.milestone + r.counts.project + r.counts.attachment + r.counts.inbox);
  expect(r.total).toBe(r.counts.todo);
});
it.each(['due', 'start', 'updated', 'priority', 'name'] as const)('sort %s, nulls last', ...);
it('groupByType partitions in type rank order, keeping the sort inside each part', ...);
it('limit/offset page through; limit > 200 throws invalid', ...);
it('literal % and _ and quotes; 300-char query returns []', () => {
  expect(searchAll(db, { q: '50%' }, today, 'mon').hits.map((h) => h.title)).toEqual(['Hit 50% of tests']);
  expect(searchAll(db, { q: 'x'.repeat(300) }, today, 'mon').hits).toEqual([]);
});
it('5k tasks under 100ms', () => { /* seed 5000 tasks; time searchAll({q:'task'}) */ });
```

- [ ] **Step 2: Run** `npx vitest run test/search-all.test.ts` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement** types and `searchAll`; `test/search.test.ts` must stay green unchanged.
- [ ] **Step 4: Run** `npm test` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(engine): searchAll with filters, relevance, sort and counts`

---

### Task 3: HTTP and MCP (spec §6.3, §7)

**Files:**
- Create: `src/domain/search-params.ts`
- Modify: `src/domain/search.ts` (`search(db, q, opts?: { limit?: number; perType?: number; type?: SearchType })`), `src/server/app.ts`, `src/mcp/tools.ts`, `docs/agent-instructions.md`
- Test: `test/search-http.test.ts`, extend `test/mcp.test.ts`

**Interfaces:**
- Consumes: `searchAll`, `SearchQuery` (Task 2).
- Produces: `parseSearchParams(p: URLSearchParams): SearchQuery` — param names and values exactly as spec §5.1 (`q, type, in, status, prio, by, when, archived, sort, group`, plus `limit`, `offset`); throws `GameplanError('invalid', '<param> …')` on a bad value.
- Produces: `GET /api/search/results` → `SearchResult`; `GET /api/search` accepts `per_type`, `type`, and returns hits with the optional fields filled.
- Produces: MCP `search` args `{ q, types?, projects?, status?, priority?, done_by?, when?, include_archived?, sort?, limit? }` → `{ total, hits: [{ type, id, title, path, task_id?, status?, end?, due? }] }` when any filter is given; the old array when only `q`.

- [ ] **Step 1: Write the failing tests**

```ts
it('old /api/search call returns the same items in the same order', async () => {
  // same seed as test/search.test.ts first case
  expect((await get('/api/search?q=read')).map((h) => [h.type, h.title])).toEqual([
    ['task', 'README'], ['todo', 'Proofread intro'], ['attachment', 'README.md'], ['project', 'Ready set'],
  ]);
});
it('per_type=3 caps each type', ...);
it('to-do and attachment hits carry taskId', ...);
it('/api/search/results parses every §5.1 param', async () => {
  const r = await get('/api/search/results?q=release&type=task&status=open,review&prio=p1&by=ai&when=week&sort=due&group=1&archived=1');
  expect(r).toMatchObject({ total: expect.any(Number), counts: expect.any(Object) });
});
it.each([['type=bogus', 'type'], ['status=later', 'status'], ['when=2026-13-01..2026-12-01', 'when'], ['limit=500', 'limit']])(
  '%s → 400 naming %s', async (qs, name) => { const res = await raw(`/api/search/results?q=x&${qs}`); expect(res.status).toBe(400); expect((await res.json()).error.message).toContain(name); });
it('unknown project slug → 200 with 0 results', async () => {
  expect((await get('/api/search/results?q=release&in=gone')).total).toBe(0);
});
// mcp.test.ts
it('search without filters is unchanged; with status open + types task returns only open tasks', ...);
```

- [ ] **Step 2: Run** `npx vitest run test/search-http.test.ts test/mcp.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.** `today` and `week_start` from settings/clock as the other routes do. Add one line to `docs/agent-instructions.md`: search takes `types`, `status`, `projects`, `when` to narrow results.
- [ ] **Step 4: Run** `npm test` — PASS.
- [ ] **Step 5: Commit** `feat(api,mcp): search results endpoint and search filters`

---

### Task 4: Shell layout, top bar, capture (spec §3.1, §3.3, §3.4, §4.3, §4.4)

**Files:**
- Create: `ui/src/shell/TopBar.tsx`, `ui/src/shell/top-bar.css`, `ui/src/lib/useCaptureField.ts`
- Modify: `ui/src/styles/tokens.css` (`--gp-topbar: 48px`), `ui/src/app/app.css` (`.gp-content`; `.gp-card` margin `0 var(--gp-s8) var(--gp-s8) 0`), `ui/src/app/App.tsx`, `ui/src/screens/home/Home.tsx`, `ui/src/screens/inbox/Inbox.tsx`, `ui/src/screens/menubar/MenuBar.tsx`
- Test: `ui/test/top-bar.test.tsx`, `ui/test/capture-field.test.tsx`; existing `home`, `inbox`, `menubar` tests stay green

**Interfaces:**
- Produces: `useCaptureField(opts?)` with the exact return shape of spec §4.4; `submit()` is a no-op while `pending`.
- Produces: `<TopBar search={ReactNode} />` — renders the drag-region bar, the `search` slot at the left (Task 5 fills it; until then a plain icon button that does nothing), the capture control at the right.
- Produces: Added note: visible 4000ms after a capture, restarted by a new one; `Undo` → `triage(id, { as: 'dismiss' })` then text `Removed` for 1500ms. Below a bar width of 960px (`ResizeObserver` on the bar) the note renders inside the capture field (spec §3.4).

- [ ] **Step 1: Write the failing tests**

```ts
it('bar and spacer are drag regions; controls are not', () => {
  renderApp();
  const bar = screen.getByRole('toolbar');
  expect(bar).toHaveAttribute('data-tauri-drag-region');
  expect(screen.getByRole('textbox', { name: 'Capture to Inbox' })).not.toHaveAttribute('data-tauri-drag-region');
});
it('Enter captures, clears, keeps focus, shows Added to Inbox', ...);
it('blank text sends nothing', ...);
it('second Enter while the first capture is pending sends nothing', async () => {
  holdNextPost(); type('{Enter}'); type('{Enter}'); release(); expect(posts('/api/inbox')).toHaveLength(1);
});
it('error keeps the text and shows an error toast', ...);
it('Undo dismisses the captured item, then shows Removed', ...);
it('Added note hides after 4s; a new capture restarts the timer', ...);   // fake timers
it('under 960px the note shows inside the field', ...);                 // mock ResizeObserver width 900
it('Home, Inbox and menu bar fields capture through the same hook', ...);
```

- [ ] **Step 2: Run** `npx vitest run ui/test/top-bar.test.tsx ui/test/capture-field.test.tsx` — FAIL.
- [ ] **Step 3: Implement.** Layout per spec §3.1; bar has no background. Capture control sizes and states per §4.3.
- [ ] **Step 4: Run** `npm test && npm run typecheck` — PASS.
- [ ] **Step 5: Commit** `feat(ui): top bar in the window frame with an always-wide capture field`

---

### Task 5: Quick search, ⌘K, removal of the palette (spec §4.1, §4.2, §4.5)

**Files:**
- Create: `ui/src/search/QuickSearch.tsx`, `ui/src/search/quick-search.css`, `ui/src/lib/recentSearches.ts`
- Modify: `ui/src/screens/inbox/Inbox.tsx` (reads `?item=<id>`: selects that row and scrolls it into view; unknown id → ignored), `ui/src/api/types.ts` (re-export `SearchType`, `SearchQuery`, `SearchResult` from the engine like `SearchHit`), `ui/src/shell/TopBar.tsx` (search slot → `<SearchControl />` inside `QuickSearch.tsx`), `ui/src/shell/Sidebar.tsx` (remove Search item and `onSearch` prop), `ui/src/app/App.tsx` (shortcuts; remove `searching` state), `ui/src/api/hooks.ts` (`useSearch(q, opts?: { perType?: number; type?: SearchType })`), `ui/src/app/routes.ts` (`paths.search(state?: Partial<SearchUrlState>)`, used here only with `{ q }`)
- Delete: `ui/src/search/SearchPalette.tsx`, `ui/src/search/search.css`; rewrite `ui/test/search.test.tsx` for the new control
- Test: `ui/test/search.test.tsx`, `ui/test/recent-searches.test.ts`

**Interfaces:**
- Produces: `recentSearches.list(): string[]`, `recentSearches.push(q: string): void` (dedupe, newest first, max 4, key `gp.recentSearches`, never throws).
- Produces: `openSearchHit(hit: SearchHit, navigate)` in `QuickSearch.tsx` — the per-type routing table of spec §4.2 (task → `paths.task`, milestone → `paths.group(…,'milestone',…)`, to-do → task + `tab=todos`, link → task, project → `paths.project`, inbox → `/inbox?item=<id>`). Task 6 reuses it for non-task rows.
- Consumes: `/api/search?q=&per_type=3` (Task 3).

- [ ] **Step 1: Write the failing tests**

```ts
it('icon opens the field on click, ⌘K and / (not while typing in another field)', ...);
it('Esc clears text first, then closes and returns focus', ...);
it('Recent shows up to 4 and survives a throwing localStorage', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
  openSearch(); expect(screen.queryByText('Recent')).toBeNull();
});
it('groups render in order Tasks, Milestones, To-dos, Projects, Links, Inbox; empty groups hidden', ...);
it('↑↓ wrap; Enter opens the highlighted row by type', ...);
it('⌘Enter and Show all open /search?q=', ...);
it('a slow response for an older query never shows under a newer query', async () => {
  respondLater('/api/search?q=re&per_type=3'); type('re'); type('lease');
  respondNow('/api/search?q=release&per_type=3', [hit('Release')]); flushLater([hit('Read me')]);
  expect(screen.queryByText('Read me')).toBeNull();
});
it('sidebar has no Search item; SearchPalette is gone', ...);
it('hover or focus on the icon shows the tooltip Search ⌘K after 500ms', ...);
it('/inbox?item=<id> selects and scrolls to that item; an unknown id is ignored', ...);
```

- [ ] **Step 2: Run** `npx vitest run ui/test/search.test.tsx ui/test/recent-searches.test.ts` — FAIL.
- [ ] **Step 3: Implement.** Combobox/listbox ARIA per §4.1; debounce 120ms; `placeholderData: keepPreviousData` but render only when the data's query equals the current debounced query (compare against the query key, as the old palette's `settled` check did).
- [ ] **Step 4: Run** `npm test && npm run typecheck` — PASS.
- [ ] **Step 5: Commit** `feat(ui): search in the top bar with quick results; remove the palette`

---

### Task 6: Search results screen (spec §5.1, §5.2, §5.4, §5.5)

**Files:**
- Create: `ui/src/screens/search/SearchScreen.tsx`, `SearchFilters.tsx`, `ResultRow.tsx`, `search-screen.css`
- Modify: `ui/src/app/routes.ts`, `ui/src/app/App.tsx` (route `/search`), `ui/src/api/hooks.ts`, `ui/src/api/live.ts` (invalidate `['search-results']` on every write event), `ui/src/shell/TopBar.tsx` (on `/search` the field edits `q` with 250ms debounce and `replace`)
- Test: `ui/test/search-screen.test.tsx`, extend `ui/test/routing.test.ts`

**Interfaces:**
- Produces: `interface SearchUrlState { q: string; type?: SearchType; in: string[]; status: ('open'|'review'|'done')[]; prio: ('p1'|'p2'|'p3')[]; by: ('manual'|'ai'|'together')[]; when?: string; archived: boolean; sort: 'relevance'|'due'|'start'|'updated'|'priority'|'name'; group: boolean; task?: string; taskIn?: string }`
- Produces: `parseSearchUrl(search: string): SearchUrlState`, `searchUrl(s: Partial<SearchUrlState>): string` (omits defaults; param names of spec §5.1, `taskIn` ↔ `task_in`).
- Produces: `useSearchResults(s: SearchUrlState, page: number)` → `SearchResult` with `limit 50`, `offset page*50`; pages accumulate for **Show more**.
- Produces: `<ResultRow hit term selected compact onOpen />`, `<TypeIcon hit />` (spec §5.4).

- [ ] **Step 1: Write the failing tests**

```ts
it('parseSearchUrl(searchUrl(s)) round-trips every field; defaults are omitted', ...);
it('header shows “release” and the total; tabs show counts, 0 dimmed', ...);
it('choosing Status Open adds a chip Status Open and status=open to the URL; × removes it', ...);
it('Clear appears with any filter and resets them all', ...);
it('sort menu: picking Due date sets sort=due; Group by type sets group=1', ...);
it('Show more loads the next 50', ...);
it('empty q → Search your projects with Recent buttons', ...);
it('no match without filters → No results for “q”', ...);
it('no match with filters → No results with these filters, Clear filters, Show 3 in archived projects sets archived=1', ...);
it('a 400 from the API shows an error toast and keeps the last results', ...);
it('an SSE write event refetches without dropping task, filters or the highlighted row', ...);
it('RTL titles render with dir=auto; % and quotes in q show literally in the title', ...);
```

- [ ] **Step 2: Run** `npx vitest run ui/test/search-screen.test.tsx ui/test/routing.test.ts` — FAIL.
- [ ] **Step 3: Implement** layout per §5.2 (columns Name · Status · Dates · Done by · Prio; 52px rows; filter menus with checkboxes; Dates menu: Overdue / This week / Next 2 weeks / Custom range… with two date fields).
- [ ] **Step 4: Run** `npm test && npm run typecheck` — PASS.
- [ ] **Step 5: Commit** `feat(ui): search results screen with type tabs, filters and sort`

---

### Task 7: Task pane on the results screen, Open in timeline, keys, e2e, docs (spec §5.3, §5.6, §11)

**Files:**
- Modify: `ui/src/app/App.tsx` (pane slug = `taskIn` on `/search`; `<Pane slug outsideProject />`), `ui/src/pane/Pane.tsx`, `ui/src/pane/TaskPane.tsx` (header button), `ui/src/screens/search/SearchScreen.tsx` (row → `task`/`task_in`; keys), `docs/ui/screens.md`, `docs/ui/ui-rules.md`, `docs/ui/ui-tokens.md`, `docs/ui/content-rules.md`
- Create: `e2e/search.spec.ts`
- Test: extend `ui/test/search-screen.test.tsx`

**Interfaces:**
- Consumes: `SearchUrlState`, `searchUrl` (Task 6), `openSearchHit` (Task 5).
- Produces: `Pane` prop `outsideProject?: boolean`; `TaskPane` shows **Open in timeline** (before the pencil) only when it is set → `navigate(paths.task(slug, id, 'timeline'))`.

- [ ] **Step 1: Write the failing tests**

```ts
it('clicking a task row opens the pane beside the results; list shows Name + Status only', ...);
it('to-do row opens its task on the To-dos tab; link row on Details', ...);
it('Open in timeline navigates to /p/<slug>/timeline?task=<id>', ...);
it('Open in timeline is absent on project routes', ...);
it('task param for a deleted task closes the pane and drops the param', ...);
it('↑↓ move the highlight, Enter opens, Esc closes the pane, second Esc focuses the top-bar field', ...);
```
```ts
// e2e/search.spec.ts
test('top bar search to timeline', async ({ page }) => {
  // type "release" → dropdown → Meta+Enter → /search → Status: Open → click "Signed npm 1.0 release"
  // → pane visible → Open in timeline → URL /p/mcp-pipe/timeline?task=… and the bar is in view
});
test('top bar capture and undo', async ({ page }) => {
  // capture "From e2e" → Inbox lists it → back, capture again → Undo → Inbox no longer lists the second
});
```

- [ ] **Step 2: Run** `npx vitest run ui/test/search-screen.test.tsx` and `npm run e2e -- search.spec.ts` — FAIL.
- [ ] **Step 3: Implement**; then update the four `docs/ui/*.md` files as spec §11 lists (top bar, search results, removed palette and sidebar item, `--gp-topbar` and widths, §8 strings).
- [ ] **Step 4: Run** `npm test && npm run typecheck && npm run e2e && (cd src-tauri && cargo test)` — all PASS. Manual in the built app (`npm run app:build`): drag by the top bar spacer and the sidebar top; ⌘K; capture + Undo; results → pane → Open in timeline.
- [ ] **Step 5: Commit** `feat(ui): task pane on search results with Open in timeline; docs`
