import { AUTO_ORDER } from './palette';

type AreaRef = { id: string; color: string | null };

/**
 * The one colour of an area, used by the task bar, the List tab, the task pane and settings. The engine
 * gives every area a colour; an area that still has none takes the palette slot of its position in the
 * project's list (the same hex the engine's backfill gives it).
 */
export function areaColour(area: AreaRef, areas: readonly { id: string }[]): string {
  if (area.color) return area.color;
  const i = Math.max(0, areas.findIndex((a) => a.id === area.id));
  return AUTO_ORDER[i % AUTO_ORDER.length]!.hex;
}
