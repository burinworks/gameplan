type Listener = (taskId: string) => void;
const listeners = new Set<Listener>();

export function requestCentre(taskId: string): void {
  for (const l of listeners) l(taskId);
}

export function onCentreRequest(fn: Listener): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
