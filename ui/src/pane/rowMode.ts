export type RowMode = { kind: 'idle' } | { kind: 'renaming'; id: string } | { kind: 'linking'; id: string };

export const IDLE_ROW: RowMode = { kind: 'idle' };

export function liveRowMode(mode: RowMode, shown: (id: string) => boolean): RowMode {
  return mode.kind !== 'idle' && !shown(mode.id) ? IDLE_ROW : mode;
}

export const isRow = (mode: RowMode, kind: 'renaming' | 'linking', id: string): boolean => mode.kind === kind && mode.id === id;
