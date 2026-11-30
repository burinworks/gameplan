import { useState } from 'react';
import { useLocation } from 'wouter';
import { useRestore } from '../../api/hooks';
import { paths } from '../../app/routes';
import { DeleteProject } from '../../sheets/DeleteProject';
import { ArchiveProjectSheet } from './ArchiveProjectSheet';

/** Project settings › Danger zone: Archive (or Unarchive) and a guarded Delete. */
export function DangerZone({ project, archived }: { project: { id: string; slug: string; name: string }; archived: boolean }) {
  const [, navigate] = useLocation();
  const restore = useRestore();
  const [sheet, setSheet] = useState<'archive' | 'delete' | null>(null);

  const unarchive = () => restore.mutate({ entity: 'project', id: project.id }, { onSuccess: () => navigate(paths.projectSettings(project.slug)) });

  return (
    <section className="ps-danger" aria-label="Danger zone">
      <h2 className="ps-danger__title">Danger zone</h2>
      <div className="ps-danger__rows">
        <div className="ps-danger__row">
          <span className="ps-danger__label">Archive project</span>
          {archived ? (
            <button type="button" className="ps-btn" disabled={restore.isPending} onClick={unarchive}>
              Unarchive
            </button>
          ) : (
            <button type="button" className="ps-btn" onClick={() => setSheet('archive')}>
              Archive
            </button>
          )}
        </div>
        <div className="ps-danger__row">
          <span className="ps-danger__label">Delete project</span>
          <button type="button" className="ps-btn ps-btn--danger" onClick={() => setSheet('delete')}>
            Delete…
          </button>
        </div>
      </div>
      {sheet === 'archive' && <ArchiveProjectSheet project={project} onClose={() => setSheet(null)} />}
      {sheet === 'delete' && <DeleteProject project={project} onClose={() => setSheet(null)} />}
    </section>
  );
}
