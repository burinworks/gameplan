import { AUTO_ORDER } from './palette';

type AreaRef = { id: string; color: string | null };

export function areaColour(area: AreaRef, areas: readonly { id: string }[]): string {
  if (area.color) return area.color;
  const i = Math.max(0, areas.findIndex((a) => a.id === area.id));
  return AUTO_ORDER[i % AUTO_ORDER.length]!.hex;
}
