import { useQueryClient } from '@tanstack/react-query';
import { setErrorLine, useRevert, useTriage, type TriageTarget } from '../../api/hooks';
import { undoStack } from '../../api/live';
import { toast, TOAST_MS } from '../../ui/toast';
import type { InboxEntry } from './ItemActions';

type InboxData = { count: number; items: InboxEntry[] };
const KEY = ['inbox'];

export function useInboxTriage() {
  const qc = useQueryClient();
  const triage = useTriage();
  const revert = useRevert();

  const refresh = () => void qc.invalidateQueries({ queryKey: KEY });

  const run = (id: string, to: TriageTarget, message: string) => {
    void qc.cancelQueries({ queryKey: KEY });
    const before = qc.getQueryData<InboxData>(KEY);
    const at = before?.items.findIndex((i) => i.id === id) ?? -1;
    const item = at >= 0 ? before!.items[at]! : undefined;
    qc.setQueryData<InboxData>(KEY, (d) => d && { count: d.count - 1, items: d.items.filter((i) => i.id !== id) });
    triage.mutate(
      { id, to },
      {
        onSuccess: () => {
          toast({ message, duration: TOAST_MS, action: { label: 'Undo', onClick: () => undo(id) } });
          refresh();
        },
        onError: () => {
          if (!item) return;
          qc.setQueryData<InboxData>(KEY, (d) => {
            if (!d || d.items.some((i) => i.id === id)) return d;
            const items = [...d.items];
            items.splice(Math.min(at, items.length), 0, item);
            return { count: d.count + 1, items };
          });
        },
      },
    );
  };

  const undo = (id: string) => {
    void undoStack.waitFor((e) => e.kind === 'triaged' && e.entityId === id).then((eventId) => {
      if (eventId) revert.mutate(eventId, { onSuccess: refresh });
      else setErrorLine("Can't undo that. Find it in Updates to bring it back.");
    });
  };

  return { run };
}
