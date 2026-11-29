/** Task ids created in this tab whose pane opens in edit mode once. */
const ids = new Set<string>();

export function markJustCreated(id: string): void {
  ids.add(id);
}
export const wasJustCreated = (id: string): boolean => ids.has(id);
export function forgetJustCreated(id: string): void {
  ids.delete(id);
}
