import { useState } from 'react';
import { useArchivedMilestones, useRestore } from '../../api/hooks';
import { Icon } from '../../ui';

export function ArchivedMilestones({ slug }: { slug: string }) {
  const rows = useArchivedMilestones(slug).data ?? [];
  const restore = useRestore();
  const [open, setOpen] = useState(false);
  if (!rows.length) return null;
  return (
    <div className="ps-msarch">
      <button type="button" className="ps-addrow" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className={`ps-msarch__chev${open ? '' : ' is-closed'}`}>
          <Icon name="chevronDown" size={14} />
        </span>
        Archived
        <span className="ps-msarch__count num">{rows.length}</span>
      </button>
      {open &&
        rows.map((m) => (
          <div className="ps-msarch__row" key={m.id}>
            <span className="ps-msarch__mark" style={{ background: m.color ?? undefined }} aria-hidden="true" />
            <span className="ps-msarch__name" dir="auto" title={m.name}>
              {m.name}
            </span>
            <button type="button" className="ps-btn" aria-label={`Unarchive ${m.name}`} disabled={restore.isPending} onClick={() => restore.mutate({ entity: 'milestone', id: m.id })}>
              Unarchive
            </button>
          </div>
        ))}
    </div>
  );
}
