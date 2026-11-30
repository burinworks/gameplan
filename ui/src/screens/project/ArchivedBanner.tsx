import { useLocation } from 'wouter';
import { useRestore } from '../../api/hooks';
import { paths } from '../../app/routes';
import { today } from '../../app/today';
import { fmtDate } from '../../lib/format';
import { Icon } from '../../ui';
import '../archive/archive.css';

/** Under the header of an archived project: when it was archived, read-only, and Unarchive. */
export function ArchivedBanner({ project }: { project: { id: string; slug: string; archivedAt: string | null } }) {
  const [, navigate] = useLocation();
  const restore = useRestore();
  const when = project.archivedAt ? `Archived ${fmtDate(project.archivedAt.slice(0, 10), today())}` : 'Archived';
  return (
    <div className="ar-banner" role="status" aria-label="Archived">
      <span className="ar-banner__icon" aria-hidden="true">
        <Icon name="archive" size={14} />
      </span>
      <span className="ar-banner__text">{`${when} · read-only`}</span>
      <button
        type="button"
        className="ar-banner__btn"
        disabled={restore.isPending}
        onClick={() => restore.mutate({ entity: 'project', id: project.id }, { onSuccess: () => navigate(paths.project(project.slug)) })}
      >
        Unarchive
      </button>
    </div>
  );
}
