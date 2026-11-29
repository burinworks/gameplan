import { Link } from 'wouter';
import { useOverview, useRestore } from '../../api/hooks';
import { paths } from '../../app/routes';
import { today } from '../../app/today';
import { fmtDate } from '../../lib/format';
import { Chip, Icon, Page } from '../../ui';
import './archive.css';

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Archived projects. A row opens the project read-only; Unarchive brings it back. */
export function Archived() {
  const ov = useOverview();
  const restore = useRestore();
  const now = today();
  const rows = ov.data?.archived ?? [];

  return (
    <Page title="Archived" count={ov.data ? rows.length : undefined} className="ar" bodyClassName="ar__body">
      {ov.data && rows.length === 0 ? (
        <p className="ar__empty">Nothing archived</p>
      ) : (
        rows.map((a) => (
          <div key={a.slug} className="ar__row">
            <Link href={paths.archivedProject(a.slug)} className="ar__name" dir="auto" title={a.name}>
              {a.name}
            </Link>
            <span className="ar__meta num">{`${plural(a.tasks, 'task')} · ${plural(a.milestones, 'milestone')}`}</span>
            <span className="ar__status">
              {a.status === 'done' && (
                <Chip tone="ok" dot>
                  Done
                </Chip>
              )}
              {a.status === 'dropped' && <Chip dot>Dropped</Chip>}
            </span>
            <span className="ar__when num">{`Archived ${fmtDate(a.archivedAt.slice(0, 10), now)}`}</span>
            <button type="button" className="ar__btn" aria-label={`Unarchive ${a.name}`} onClick={() => restore.mutate({ entity: 'project', id: a.id })}>
              Unarchive
            </button>
            <span className="ar__chev" aria-hidden="true">
              <Icon name="chevron" size={14} />
            </span>
          </div>
        ))
      )}
    </Page>
  );
}
