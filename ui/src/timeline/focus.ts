/**
 * "Centre this task on the timeline" requests from outside the timeline (the group pane's task rows).
 * The project timeline subscribes; when it isn't mounted (List tab) a request is simply dropped.
 */
type Listener = (taskId: string) => void;
const listeners = new Set<Listener>();

export function requestCentre(taskId: string): void {
  for (const l of listeners) l(taskId);
}

export function onCentreRequest(fn: Listener): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
