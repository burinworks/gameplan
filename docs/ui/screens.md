# Screens

What each screen contains, as built (2026-11-29). Layout, components and copy follow [ui-rules](ui-rules.md), [content-rules](content-rules.md) and [ui-tokens](ui-tokens.md). Changes planned on top of this are in `docs/superpowers/plans/2026-11-29-qa-round-1.md`.

## Product calls made during the build
These replace earlier spec decisions:
- **Projects have no colour.** Milestones carry colour instead (39-colour picker; the first 8 are handed out in order per project; editable in project settings). Sidebar rows have no colour dot; Home and timelines use milestone colours.
- **Execution log replaces the single resume note.** Each task keeps a list of dated entries (add, edit, delete with Undo; agents edit only their own). The newest entry is what Home's "Pick up where you left off" shows. MCP `set_resume_note` appends an entry.
- **No vault note, labels or first-milestone fields** on projects. One Repository field.
- **MCP token is always on.** Created at first start; every connect snippet includes it; "Rotate token" issues a new one. The port is a setting.
- **Day / Week / Month zoom** (not Week · Month only).
- **Task pane has tabs** (Details · To-dos · Execution log) and the title is an always-editable field.
- **Dependencies** can point to tasks or milestones; Blocks can be added and removed from the blocker's side.

## Screens
- **Sidebar**: Home · Search · Inbox (count) · Projects (`+` new project; each row name + progress, no colour; the open one has a `…` menu and expands its milestones with their colour diamond and due date, done ones muted) · Paused & archived (count) · Settings at the bottom.
- **Home**: date heading + capture field (→ Inbox). My plan (≤3, "when" chip, latest execution-log line) · Pick up where you left off · Also today. Side column: Needs review, At risk, Rescheduled. Done this week strip. Global timeline: one row per active project, milestone spans in milestone colours, diamond at due, risk ring when at risk. One primary button when Home is empty.
- **Menu bar menu** (Plan 3): capture field at the top (Enter → Inbox, menu stays open), My plan, Needs review (count), Open Gameplan, Settings…, Quit. No global shortcut.
- **Inbox**: captured items (text, by whom, age); Make task (New task pane prefilled) · Add as to-do to… · Dismiss.
- **Project header**: title is a menu button with chevron (Settings, Open repository, Archive) · tabs Timeline / List / Updates · on Timeline: Group by select (Milestone / Area) and Day / Week / Month zoom · `+` menu (New task, New milestone).
- **Timeline**: grouped by milestone or area; group header (chevron, name, due) collapses the group and hides its rows. Task bars are filled with the **area colour** (no area: the milestone colour), carry the **milestone colour as a 3px strip on the left edge**, and show completion as text. A task ending after its milestone's due gets a risk ring and a dashed line to the diamond. Milestone names sit beside their diamonds. Overlapping bars stack on extra lines in the same row. Today line on the left edge of its day column with an accent label under the date strip; the date strip names the month only where it starts; month zoom ticks per month with week sub-lines; the corner shows the month and year in view. The window grows as you scroll near either edge. Drag to move, drag edges to resize, drag a bar end onto a bar or diamond to link. Empty timeline: a card with square choices (New task, New milestone).
- **List**: shared grid with one Dates column; collapsible milestone groups (milestone colour); status dots; area falls back to its palette slot.
- **Updates**: grouped by day; All / Agents / You; avatars, detail lines, plurals; Revert per row; empty state.
- **Task pane** (right): header with filled title field, status chip and star toggle; review bar (Approve / Send back) when in review; tabs **Details** (Milestone and Area selects with "Add new", Start / End date fields, Priority and Done by rows, Depends on — tasks and milestones grouped by milestone, Blocks, Context description + links, Deliverables list) · **To-dos** (checklist with next/locked, add, drag to reorder) · **Execution log** (add, inline edit, delete with Undo; per-entry `…` menu shown on hover).
- **New task**: pane; asks for a milestone first when the project has none (milestone popover). Title, Milestone, Area, Start (default tomorrow), End, Priority, Done by, Depends on, Context. Draft shows dashed on the timeline.
- **New milestone**: pane with a popover date picker for due; also creatable from a popover inside the task pane's Milestone select.
- **New project**: sheet with equal template cards (Blank / Report / Launch / Research; glyph + two meta lines), a large title input with a bottom hairline, then Areas / Starts (coloured milestone preview) / Repository rows. Create stays disabled until named.
- **Project settings**: General (name, Pause/Resume and Archive status row, new-task defaults), Repository, Milestones (colour swatch → palette popover, name, due), Areas (swatch → palette popover, rename, task count, delete when unused, add).
- **Paused & archived**: two sections (Paused, Archived) with glyph tiles; Resume / Restore buttons. Archived projects cannot be opened.
- **App settings**: General · Home · Agents & MCP (endpoint with editable port + restart note, connect snippets from the engine with the token, Rotate token with a confirm sheet, "AI work needs my review", agent policy switches, connected agents) · Data (real database folder, backups, export).
- **Search**: ⌘K palette over projects, milestones, tasks, to-dos, attachments.

## Scheduling rules (UI-relevant)
- Today = local date in the configured time zone. Calendar days, inclusive.
- UI drags never cascade; agents' `reschedule_task` may cascade.
- Milestones have a due date only (no start).
