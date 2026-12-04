# Top bar and search — technical spec

**Status:** approved mockups (design canvas, row "Round 2 · top bar + search", v27). Design round 2, item 1 of 6.
**Builds on:** `main` after Plan 3 (the app instance) — the Tauri shell, `ui/src/shell/native.ts`, the menu bar popover.
**Next step:** an implementation plan in `docs/superpowers/plans/` written from this spec.

## 1. What changes, in one screen

- The 48px strip between the window edge and the white card becomes a **top bar**: a search control at its left end, an always-wide **capture** field at its right end, and empty space that drags the window.
- **Search** is an icon that grows into a field with grouped quick results. A full **search results screen** (`/search`) has type tabs, filters, sort, and opens tasks in the pane beside the results.
- The sidebar "Search" item and the ⌘K palette (`ui/src/search/SearchPalette.tsx`) are **removed**. ⌘K now focuses the top-bar search.
- The engine's search grows filters, sort, per-type counts and richer hits; MCP `search` takes the same filters.
- Other capture fields (Home header, Inbox page, menu bar popover) **stay**; they share one capture hook so they behave the same.

Out of scope: animations beyond the width transition (round 2 · 2), narrow-window layouts of the bar (round 2 · 6 — this spec only sets the floors in §3.4), full-text search of descriptions beyond `LIKE` (see §6.6).

## 2. Entry-point map

| Entry point | File | After this change |
|---|---|---|
| Top bar capture | `ui/src/shell/TopBar.tsx` (new) | new |
| Home header capture | `ui/src/screens/home/Home.tsx` | unchanged look; uses `useCaptureField` |
| Inbox page capture | `ui/src/screens/inbox/Inbox.tsx` | unchanged look; uses `useCaptureField` |
| Inbox empty state "Capture something" | `Inbox.tsx` | unchanged (focuses the Inbox field) |
| Menu bar popover capture | `ui/src/screens/menubar/MenuBar.tsx` | unchanged look; uses `useCaptureField` |
| Agents: MCP `capture` | `src/mcp/tools.ts` | unchanged |
| Top bar search + ⌘K | `TopBar.tsx` + `ui/src/search/QuickSearch.tsx` (new) | new |
| Search results | `ui/src/screens/search/SearchScreen.tsx` (new), route `/search` | new |
| Sidebar "Search" | `ui/src/shell/Sidebar.tsx` | removed (prop `onSearch` goes) |
| ⌘K palette | `ui/src/search/SearchPalette.tsx` + `search.css` | deleted |
| Inbox "Add as to-do…" task picker | `Inbox.tsx` | unchanged (uses `GET /api/search`, now with `type=task`) |
| Agents: MCP `search` | `src/mcp/tools.ts` | gains filters (§7) |

The same table lives in the vault note and on the canvas board "Capture & search map"; keep this one canonical.

## 3. Window layout

### 3.1 Structure
```
.gp-window
  .gp-app (row)
    Sidebar (232px, traffic lights on its top line — unchanged)
    .gp-content (column, flex 1)          ← new wrapper
      TopBar (height var(--gp-topbar))     ← new
      .gp-card (margin 0 8px 8px 0)        ← was 8px on all sides but left
```
- New token `--gp-topbar: 48px` in `ui/src/styles/tokens.css`. `.gp-card` top margin becomes 0 because the bar supplies the 48px.
- The bar has no background: it sits on the window glass (`win` material; native vibrancy in Tauri).
- Bar controls are vertically centred at y = 24, the traffic lights' centre line (sidebar `padding-top` already reserves that line in Tauri).

### 3.2 Window dragging — fixes a bug in the current app
**Bug today (Plan 3 build):** the window can't be moved. The main window uses `TitleBarStyle::Overlay` + `hidden_title(true)` (`src-tauri/src/windows.rs:50`), which removes the native title bar, and the page marks no drag region anywhere. The capability (`src-tauri/capabilities/default.json`) also lacks the permission the drag region needs.

**Fix (first task of the plan, ships on its own before the rest):**
1. Add `"core:window:allow-start-dragging"` to `permissions` in `src-tauri/capabilities/default.json` (main window only is enough; the popover must not drag).
2. Mark drag regions with `data-tauri-drag-region`:
   - the top bar element and its spacer (search and capture controls do not carry it — Tauri only drags when the pressed element itself has the attribute);
   - the sidebar's top strip (the traffic-light row, full sidebar width, 48px) — so the window is also grabbable where the old title bar was.
3. Double-click on a drag region zooms the window (Tauri does this for drag regions on macOS); no extra code.
4. In a browser tab (`data-shell="web"`) the attribute does nothing.

**Test:** a UI test asserts the top bar, its spacer and the sidebar top strip have `data-tauri-drag-region` and the search/capture controls don't; a Rust/config test (or a check in `scripts/`) asserts the capability lists `core:window:allow-start-dragging`. Manual: drag the window by the top bar and by the sidebar top in the built app.

### 3.3 Overlays
Sheets (New project, Delete project) and the engine-down bar keep covering the whole window, top bar included. The quick-results dropdown and the "Added" note are the only things that render above the card from the bar.

### 3.4 Width floors (until round 2 · 6 designs narrow layouts)
At the current minimum window width (1080px): content width is 1080 − 232 − 8 = 840px; search (open) 340 + capture 380 + gaps fits, but not with the ~190px Added note as well. Rule: when the bar is narrower than 960px, the Added note renders **inside** the capture field instead (green check + `Added to Inbox` as the placeholder, `Undo` as the trailing button) for the same 4s. Round 2 · 6 owns any other narrow-window change.

## 4. Top bar controls

### 4.1 Search control (`TopBar` left)
| State | Look | How you get there |
|---|---|---|
| Resting | 30×30 icon button, `text2` icon, radius 8, no fill | default |
| Hover / focus-visible | `sel` fill; tooltip "Search ⌘K" after 500ms | pointer / Tab |
| Open, empty | 340×30 field, `input` fill, 1.5px accent ring, placeholder `Search projects, tasks, to-dos…`, trailing `esc` key hint; Recent dropdown | click, ⌘K, or `/` when no field has focus |
| Open, typing | same field, trailing clear (×) button; quick results dropdown | typing |

- Width animates 30 → 340px over `--gp-fast` with ease-out; `prefers-reduced-motion` → instant (existing token rule).
- **Esc:** with text → clears it; empty → closes (shrinks, focus returns to where it was). Click outside → closes, keeps the text for next open within the session.
- **Recent:** last 4 distinct queries that led to opening a result or the results screen. Stored in `localStorage` key `gp.recentSearches` (array of strings, newest first). Wrapped in try/catch; missing storage = no Recent section. Click a recent query → fills the field.
- Accessibility: the field is `role="combobox"` with `aria-expanded`, `aria-controls` = the listbox id, `aria-activedescendant` = the highlighted option.

### 4.2 Quick results dropdown (`ui/src/search/QuickSearch.tsx`)
- 520px wide popover (`menu` material, radius 12), anchored at the field's left edge, 4px below the bar's bottom line. Max height: 60% of the window; scrolls inside.
- Query: debounced 120ms, `GET /api/search?q=<q>&per_type=3` (§6.3). Groups in this order, empty groups hidden: Tasks · Milestones · To-dos · Projects · Links · Inbox. Group label = section label style (11px, `text3`).
- Row (40px): type icon (§5.4), title with the matched part underlined in accent (1.5px, offset 3px, weight 600), path below in `text3`; tasks show a status pill only when Done or In review.
- Last row: `Show all <total> results` with `⌘↵` hint → opens `/search?q=<q>`.
- Keys: ↑/↓ move (wraps), Enter opens the highlighted row (the first row is highlighted by default), ⌘Enter opens the results screen. Mouse hover moves the highlight.
- Opening a row: task → `paths.task(slug, id)` on the timeline (centred, pane open — existing `focus.ts`); milestone → `paths.group(slug, 'milestone', id)`; to-do → its task with the To-dos tab; link → its task (Details); project → `paths.project(slug)`; inbox item → `/inbox?item=<id>` (selects and scrolls to it). Then the field closes and the query goes to Recent.
- While loading the first result set: no spinner; keep the previous results until the new ones land (TanStack `placeholderData: keepPreviousData`). No match: one muted row `No matches` plus the `Show all` row hidden.

### 4.3 Capture control (`TopBar` right)
- Always 380×30, `sel` fill at rest, inbox icon, placeholder `Capture to Inbox…`. Focused: `input` fill + accent ring; trailing `↵` hint once text is non-blank.
- Enter: trims; blank → nothing. Otherwise `POST /api/inbox {text}`; on success clear the field, keep focus, show the **Added** note; on failure keep the text and show the existing error toast (`toast({kind:'error', …})`).
- **Added note:** left of the field: green check, `Added to Inbox`, `Undo` button. Visible 4s, then fades (`--gp-fast`). A new capture restarts the timer. **Undo** = `POST /api/inbox/:id/triage {as:'dismiss'}` (capture events are not revertible), then the note says `Removed` for 1.5s.
- Esc blurs the field (text kept).

### 4.4 Shared capture hook
`ui/src/lib/useCaptureField.ts`:
```ts
export function useCaptureField(opts?: { onAdded?: (item: InboxItem) => void }): {
  text: string; setText(v: string): void;
  submit(): Promise<void>;           // trims, ignores blank, keeps text on error
  pending: boolean; error: string | null;
  lastAdded: InboxItem | null; undo(): Promise<void>; // dismiss lastAdded
}
```
Home, Inbox, MenuBar and TopBar all use it. Placeholders stay as they are per surface (the Inbox one differs — open question §10).

### 4.5 Shortcuts (`ui/src/app/App.tsx`)
- `mod+k` → open + focus top-bar search (was: open palette).
- `/` → same, only when focus is not in a text field.
- No shortcut for capture (unchanged decision: no global shortcuts).

## 5. Search results screen

### 5.1 Route and URL state
`/search` — `paths.search(state)` in `ui/src/app/routes.ts`. The URL is the whole state:

| Param | Values | Default |
|---|---|---|
| `q` | text | required (empty → empty state) |
| `type` | `task` · `todo` · `milestone` · `project` · `attachment` · `inbox` | all |
| `in` | project slugs, comma-separated | all |
| `status` | `open` · `review` · `done`, comma-separated | all |
| `prio` | `p1,p2,p3` subset | all |
| `by` | `manual,ai,together` subset | all |
| `when` | `overdue` · `week` · `2weeks` · `YYYY-MM-DD..YYYY-MM-DD` | any |
| `archived` | `1` | off |
| `sort` | `relevance` · `due` · `start` · `updated` · `priority` · `name` | `relevance` |
| `group` | `1` (group by type) | off |
| `task` + `task_in` | task id + its project slug: pane open | none |

Back/forward restores everything. The top-bar field shows `q` while on `/search`; editing it there updates `q` (debounced 250ms, `replace` history) instead of opening the dropdown.

### 5.2 Layout (`SearchScreen.tsx`)
- Header: title `“<q>”` (20px/600) + total in `text3`; right: **Sort** button (`Sort <value> ▾`).
- Row 2: type tabs (segmented, with counts; a tab with 0 is dimmed but clickable).
- Row 3: filter buttons Project · Status · Priority · Done by · Dates, each a menu with checkboxes (Dates: Overdue / This week / Next 2 weeks / Custom range…). An applied filter renders as a chip `Label Value ×` (`Status Open`, `Project mcp-pipe`, two values → `Status Open, Review`). `Clear` link appears when any filter is applied. Right end: `Include archived` switch.
- Sort menu (right-aligned under the button): Relevance · Due date · Start date · Recently updated · Priority · Name, then a `Group by type` switch.
- List: column headers Name · Status · Dates · Done by · Prio; 52px rows; matched text underlined as in §4.2; path below the title. With a pane open the list keeps only Name + Status.
- Pagination: first 50; `Show more` button at the end loads the next 50.

### 5.3 Opening things
- Task row → sets `task`/`task_in`: the existing `Pane` opens beside the results (the list narrows, stays scrollable, row stays highlighted with a 2px accent inset).
- To-do row → same, with the To-dos tab. Link row → same, Details tab.
- Milestone, project, inbox rows → navigate away exactly as in §4.2.
- **Open in timeline** button in the task pane header (before the pencil), shown only when the pane is open outside its project's routes: navigates to `paths.task(slug, id, 'timeline')` (centres the bar, pane open).
- Keys: ↑/↓ move the row highlight, Enter opens, Esc closes the pane (then a second Esc returns focus to the top-bar field).

### 5.4 Type icons (28px tile, `sel` fill)
task = rounded bar in its area colour (milestone colour when no area) · milestone = diamond in its colour · to-do = checkbox (green check when done) · project = folder · link = PR/commit/link icon by `kind` · inbox = inbox tray.

### 5.5 Empty and edge states
| Case | Shows |
|---|---|
| `q` empty | `Search your projects` + Recent queries as buttons |
| No match, no filters | `No results for “<q>”` |
| No match with filters | `No results with these filters` · `Clear filters` · `Show N in archived projects` (only when `archived` is off and `archivedCount > 0`) |
| Engine down | existing EngineDown bar; list keeps last results |
| Task in `task` param no longer exists | pane closes, `task` param removed (replace) |

### 5.6 Pane wiring
`App.tsx` computes the pane's slug from `/p/:slug` today. On `/search` it reads `task_in`. `Pane` gets a new prop `outsideProject?: boolean` that the `TaskPane` header uses to show **Open in timeline**. New-task / group panes are not available on `/search`.

## 6. Engine

### 6.1 Types (`src/domain/types.ts`)
```ts
export type SearchType = 'project' | 'milestone' | 'task' | 'todo' | 'attachment' | 'inbox';
export interface SearchQuery {
  q: string;
  types?: SearchType[];
  projects?: string[];                 // slugs
  status?: ('open' | 'review' | 'done')[];
  priority?: ('p1' | 'p2' | 'p3')[];
  doneBy?: ('manual' | 'ai' | 'together')[];
  when?: 'overdue' | 'week' | '2weeks' | { from: string; to: string };
  includeArchived?: boolean;
  sort?: 'relevance' | 'due' | 'start' | 'updated' | 'priority' | 'name';
  groupByType?: boolean;
  limit?: number;                      // default 50, max 200
  offset?: number;
}
export interface SearchHit {          // existing fields kept, new ones optional
  type: SearchType; id: string; title: string; project: string; path: string;
  projectName?: string;
  taskId?: string;                     // to-dos and attachments: their task
  milestone?: { id: string; name: string; color: string | null };
  areaColor?: string | null;
  status?: string;                     // native status of the hit
  start?: string | null; end?: string | null; due?: string | null;
  priority?: string; doneBy?: string; important?: boolean;
  done?: boolean;                      // to-dos
  kind?: string; ref?: string | null; state?: string | null; // attachments
  archived?: boolean;                  // inside an archived project
  updatedAt?: string;
  score: number;
}
export interface SearchResult {
  hits: SearchHit[]; total: number;
  counts: Record<SearchType | 'all', number>; // after all filters except `types`
  archivedCount: number;               // matches only in archived projects (when includeArchived is off)
}
```

### 6.2 `searchAll(db, query: SearchQuery, today: string): SearchResult` (`src/domain/search.ts`)
- **Matching:** case-insensitive `LIKE` (existing escaping) on: project name/slug; milestone name; task title and description; to-do title; attachment title, url, ref; inbox text. Soft-deleted rows (`archived_at` on the row itself) never match. Archived projects match only with `includeArchived`.
- **Status mapping** (filter `status`):

| Type | open | review | done |
|---|---|---|---|
| task | todo, doing | review | done, cancelled |
| to-do | not done | — | done |
| milestone | planned, active | — | done |
| project | active, paused | — | done, dropped |
| attachment, inbox | follow their task / untriaged = open | — | triaged = done |

- **Priority / done by / dates** apply to tasks; to-dos and attachments inherit their task's values; milestones match `when` by `start..due`; projects and inbox items are excluded when any of these three filters is set.
- **When:** `overdue` = end (or due) < today and not done; `week` = overlaps today … end of this week (setting `week_start`); `2weeks` = overlaps today … today+13; range = overlaps `[from, to]`.
- **Relevance score** (higher first): title equals q 100 · title starts with q 80 · a word in the title starts with q 60 · title contains q 40 · only description/url/ref/path matches 20; +10 if open; −20 if its project isn't active; ties → type rank (task, milestone, to-do, project, link, inbox) → `ord` → title.
- **Sort keys:** `due` = task end, milestone due, to-do/link → their task's end, others last; `start` likewise with start; `updated` = task `updated_at`, to-do `done_at`, attachment `at`, inbox `created_at`, others `created_at`, newest first; `priority` = p1 → p3 then relevance; `name` = title A→Z. Nulls last. `groupByType` → stable partition by type rank, each part sorted by the key.
- **Counts:** computed with every filter except `types`. `total` = `counts[types]` (or `counts.all`).
- **Size:** at Alex's scale (a few thousand rows) the UNION + in-memory score/sort is fine. Budget: < 30ms for 5k tasks on an M-series Mac; a test seeds 5k tasks and asserts < 100ms. FTS5 is a later option if this is exceeded.

### 6.3 HTTP (`src/server/app.ts`)
- `GET /api/search?q=` — **kept** for the dropdown and the Inbox task picker. Returns `SearchHit[]` (now with the optional fields). New optional params: `per_type=<n>` (top n per type, by relevance), `type=<t>`.
- `GET /api/search/results?<params of §5.1>` — **new**, returns `SearchResult`. Invalid params → `400 invalid` naming the param (same error shape as today).

### 6.4 UI client (`ui/src/api/hooks.ts`)
- `useSearch(q, { perType?, type? })` — existing hook, options added.
- `useSearchResults(state: SearchUrlState)` — new; `placeholderData: keepPreviousData`; query key `['search-results', state]`; invalidated by the existing live SSE handler on any write event.

### 6.5 No schema change
All fields exist (milestone `start` since migration 004). No migration.

### 6.6 Not now
Fuzzy matching, highlighting inside descriptions, FTS5, saved searches.

## 7. MCP (`src/mcp/tools.ts`)
`search` gains optional arguments mirroring `SearchQuery`: `types`, `projects`, `status`, `priority`, `done_by`, `when`, `include_archived`, `sort`, `limit` (default 20). Without them it behaves as today. The response stays compact: `{ total, hits: [{ type, id, title, path, task_id?, status?, end?, due? }] }`. `docs/agent-instructions.md`: one line on filtering search.

## 8. Copy (all new strings)
`Search` (tooltip with `⌘K`) · `Search projects, tasks, to-dos…` · `Recent` · `Show all <n> results` · `No matches` · `Capture to Inbox…` · `Added to Inbox` · `Undo` · `Removed` · `Sort` · `Relevance` · `Due date` · `Start date` · `Recently updated` · `Priority` · `Name` · `Group by type` · `All` · `Tasks` · `To-dos` · `Milestones` · `Projects` · `Links` · `Inbox` · `Project` · `Status` · `Open` · `In review` · `Done` · `Done by` · `Me` · `AI` · `Together` · `Dates` · `Overdue` · `This week` · `Next 2 weeks` · `Custom range…` · `Clear` · `Include archived` · `Show more` · `Search your projects` · `No results for “<q>”` · `No results with these filters` · `Clear filters` · `Show <n> in archived projects` · `Open in timeline`. Sentence case; curly quotes around the query.

## 9. Tests

**Engine (`test/domain/search.test.ts`)**
- score order: exact > prefix > word-start > contains > description-only.
- each status filter per type (table in §6.2); priority/done-by inherit to to-dos and links; projects and inbox drop out when those filters are set.
- `when`: overdue excludes done; `week` respects `week_start`; range overlap at both edges.
- archived: excluded by default, `archivedCount` counts them, included with the flag; soft-deleted rows never match.
- counts ignore `types`; `total` follows `types`.
- each sort key incl. nulls last; `groupByType` partition order.
- `limit`/`offset`; `limit` > 200 → `invalid`.
- 5k-task seed completes under 100ms.

**HTTP:** `/api/search` old call returns the same items as before (snapshot of the existing test); `per_type=3` caps each type; `/api/search/results` param parsing and 400s.

**MCP:** `search` without filters unchanged; with `status:['open'], types:['task']` returns only open tasks.

**UI (Vitest + Testing Library)**
- `TopBar`: icon → field on click and on ⌘K and `/`; Esc clears then closes; Recent shows ≤4 and survives a throwing `localStorage`.
- `QuickSearch`: groups order, ↑↓ wrap, Enter opens the right route per type, ⌘Enter → `/search?q=`.
- `useCaptureField`: blank ignored; error keeps text; Undo calls triage dismiss; Home, Inbox, MenuBar still capture.
- `SearchScreen`: URL ↔ state round-trip; chip removal updates the URL; empty states of §5.5; `Show N in archived projects` toggles `archived=1`; pane opens with `task`/`task_in` and **Open in timeline** navigates to the timeline route.
- Sidebar has no Search item; `SearchPalette` is gone.

**E2E (Playwright, `e2e/search.spec.ts`)**: type in the top bar → dropdown → ⌘Enter → results → filter Status Open → click a task → pane → Open in timeline → timeline with the task centred. Capture in the top bar → Inbox lists it → Undo removes it.

## 10. Open questions (decide in review; defaults chosen)
1. Home and Inbox keep their own capture fields next to the top bar one — default: keep until after round 2, then decide.
2. Inbox placeholder `Capture a thought, task or link…` differs from `Capture to Inbox…` — default: leave as is.
3. `/` as a second search shortcut — default: on (it's in-window only, not global).
4. Quick results show 3 per type — default 3; total rows ≤ ~12.

## 11. Docs to update with the build
`docs/ui/screens.md` (top bar, search results, removed palette and sidebar item), `docs/ui/ui-rules.md` (top bar layout, search keys), `docs/ui/ui-tokens.md` (`--gp-topbar`, 340/380/520 widths), `docs/ui/content-rules.md` (§8 strings), `docs/agent-instructions.md` (search filters).
