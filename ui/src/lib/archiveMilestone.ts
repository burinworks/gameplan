import { useArchive, useRestore } from '../api/hooks';
import { toast } from '../ui/toast';

export function useArchiveMilestone(): { pending: boolean; archive: (id: string, on?: { archived?: () => void; restored?: () => void }) => void } {
  const archive = useArchive();
  const restore = useRestore();
  return {
    pending: archive.isPending,
    archive: (id, on = {}) => {
      const undo = () => void restore.mutateAsync({ entity: 'milestone', id }).then(on.restored, () => undefined);
      void archive.mutateAsync({ entity: 'milestone', id }).then(
        () => {
          toast({ message: 'Milestone archived', action: { label: 'Undo', onClick: undo } });
          on.archived?.();
        },
        () => undefined,
      );
    },
  };
}
