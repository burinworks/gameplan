/**
 * To-do stages: a to-do's level is the longest chain of `after` dependencies below it (none → 0). The pane draws one
 * block per level, top to bottom — "these first, then these" — and keeps the saved order inside a block.
 */

export interface StageItem {
  id: string;
  after?: string[] | null;
}

/** Level of every to-do. Ids in `after` that are not in the list (removed to-dos) are ignored; a cycle stops counting. */
export function todoLevels(todos: readonly StageItem[]): Map<string, number> {
  const byId = new Map(todos.map((t) => [t.id, t]));
  const level = new Map<string, number>();
  const visiting = new Set<string>();
  const visit = (id: string): number => {
    const known = level.get(id);
    if (known !== undefined) return known;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    let l = 0;
    for (const a of byId.get(id)?.after ?? []) if (byId.has(a) && a !== id) l = Math.max(l, visit(a) + 1);
    visiting.delete(id);
    level.set(id, l);
    return l;
  };
  for (const t of todos) visit(t.id);
  return level;
}

/** The to-dos grouped by level (index = level), each stage in the given order. */
export function todoStages<T extends StageItem>(todos: readonly T[], levels: Map<string, number> = todoLevels(todos)): T[][] {
  const out: T[][] = [];
  for (const t of todos) {
    const l = levels.get(t.id) ?? 0;
    while (out.length <= l) out.push([]);
    out[l]!.push(t);
  }
  return out.filter((s) => s.length > 0);
}

/** A drop position: `index` inside stage `block` (counted without the moving to-do). `block === stages.length` is a new stage at the end. */
export interface Slot {
  block: number;
  index: number;
}

/** The `after` a to-do gets when dropped into stage `block`: none for the first stage, else every to-do of the stage above. */
export function afterForSlot(stages: readonly (readonly string[])[], id: string, block: number): string[] {
  return block === 0 ? [] : (stages[block - 1] ?? []).filter((x) => x !== id);
}

/** The stages after moving `id` into `to`. Stages left empty are dropped unless `keepEmpty` (a drag in progress). */
export function arrange(stages: readonly (readonly string[])[], id: string, to: Slot, opts: { keepEmpty?: boolean } = {}): string[][] {
  const next = stages.map((s) => s.filter((x) => x !== id));
  while (next.length <= to.block) next.push([]);
  next[to.block]!.splice(Math.min(to.index, next[to.block]!.length), 0, id);
  return opts.keepEmpty ? next : next.filter((s) => s.length > 0);
}

/** The first stage `id` may not move to: the stage of the nearest to-do that waits for it (Infinity when none does). */
export function firstBlockedStage(todos: readonly StageItem[], levels: Map<string, number>, id: string): number {
  let min = Infinity;
  for (const t of todos) if (t.id !== id && (t.after ?? []).includes(id)) min = Math.min(min, levels.get(t.id) ?? 0);
  return min;
}
