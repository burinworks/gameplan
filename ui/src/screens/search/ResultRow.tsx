import type { SearchHit } from '../../api/types';
import { today } from '../../app/today';
import { fmtRange } from '../../lib/format';
import { Match, StatusPill, TypeIcon } from '../../search/hitParts';
import { Chip } from '../../ui/Chip';

export { TypeIcon };

const BY: Record<string, string> = { manual: 'Me', ai: 'AI', together: 'Together' };

export function ResultRow({ hit, term, selected, compact, onOpen, id }: { hit: SearchHit; term: string; selected: boolean; compact: boolean; onOpen: () => void; id: string }) {
  const dates = hit.type === 'milestone' ? fmtRange(hit.start ?? null, hit.due ?? null, today()) : hit.start || hit.end ? fmtRange(hit.start ?? null, hit.end ?? null, today()) : '—';
  return (
    <div
      id={id}
      role="row"
      aria-selected={selected}
      tabIndex={-1}
      className={`gp-results__row${selected ? ' is-selected' : ''}${hit.archived ? ' is-archived' : ''}`}
      data-testid="result-row"
      onClick={onOpen}
    >
      <span role="gridcell" className="gp-results__name">
        <TypeIcon hit={hit} />
        <span className="gp-results__text">
          <span className="gp-results__title" dir="auto" title={hit.title}>
            <Match text={hit.title} term={term} />
          </span>
          {hit.demo && hit.type === 'inbox' && <Chip tone="accent">Demo</Chip>}
          <span className="gp-results__path" dir="auto" title={hit.path}>
            {hit.path}
          </span>
        </span>
      </span>
      <span role="gridcell" className="gp-results__cell gp-results__status">
        <StatusPill hit={hit} always />
      </span>
      {!compact && (
        <>
          <span role="gridcell" className="gp-results__cell gp-results__dates num">
            {dates}
          </span>
          <span role="gridcell" className="gp-results__cell">
            {hit.doneBy ? BY[hit.doneBy] : '—'}
          </span>
          <span role="gridcell" className="gp-results__cell gp-results__prio">
            {hit.priority ? hit.priority.toUpperCase() : '—'}
          </span>
        </>
      )}
    </div>
  );
}
