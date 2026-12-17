import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useRoute } from 'wouter';
import { useRemoveDemo } from '../api/hooks';
import { paths } from '../app/routes';
import { Button, Sheet } from '../ui';
import './delete-project.css';

export function RemoveDemo({ slug, onClose }: { slug: string | null; onClose: () => void }) {
  const [, navigate] = useLocation();
  const [onProject, params] = useRoute('/p/:slug/*?');
  const qc = useQueryClient();
  const remove = useRemoveDemo();

  const go = () => {
    if (remove.isPending) return;
    remove.mutate(undefined, {
      onSuccess: () => {
        onClose();
        if (onProject && (!slug || params.slug === slug)) navigate(paths.home, { replace: true });
        void qc.invalidateQueries();
      },
    });
  };

  return (
    <Sheet
      title="Remove the demo project?"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" label="Cancel" onClick={onClose} />
          <Button variant="primary" className="dp__delete" label="Remove demo" disabled={remove.isPending} onClick={go} />
        </>
      }
    >
      <div className="dp">
        <p className="dp__line">This deletes Launch a podcast, its tasks and the two demo Inbox items. You can add it again in Settings.</p>
      </div>
    </Sheet>
  );
}
