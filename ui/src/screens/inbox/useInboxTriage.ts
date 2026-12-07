import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useRevert, useTriage, type TriageTarget } from '../../api/hooks';
import { undoStack } from '../../api/live';
import type { InboxEntry } from './ItemActions';

type InboxData = { count: number; items: InboxEntry[] };
const KEY = ['inbox'];

export function useInboxTriage() {
  const qc = useQueryClient();
  const triage = useTriage();
  const revert = useRevert();
  const [undo, setUndo] = useState<{ message: string; id: string } | null>(null);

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
          setUndo({ message, id });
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

  const undoLast = () => {
    const id = undo?.id;
    setUndo(null);
    if (!id) return;
    void undoStack.waitFor((e) => e.kind === 'triaged' && e.entityId === id).then((eventId) => {
      if (eventId) revert.mutate(eventId, { onSuccess: refresh });
    });
  };

  return { run, undo, undoLast, clearUndo: () => setUndo(null) };
}
