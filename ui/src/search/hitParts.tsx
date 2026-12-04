import type { SearchHit } from '../api/types';
import { Chip } from '../ui/Chip';
import { Icon, type IconName } from '../ui/Icon';
import './hit-parts.css';

const LINK_ICON: Record<string, IconName> = { pr: 'pr', commit: 'commit', file: 'file', ticket: 'ticket', note: 'file', link: 'link' };

export function TypeIcon({ hit }: { hit: SearchHit }) {
  const colour = hit.areaColor ?? hit.milestone?.color ?? 'var(--gp-text3)';
  let body;
  switch (hit.type) {
    case 'task':
      body = <span className="gp-tile__bar" style={{ ['--tile' as string]: colour }} />;
      break;
    case 'milestone':
      body = <span className="gp-tile__diamond" style={{ ['--tile' as string]: hit.milestone?.color ?? 'var(--gp-text3)' }} />;
      break;
    case 'todo':
      body = <span className={`gp-tile__box${hit.done ? ' is-done' : ''}`}>{hit.done && <Icon name="check" size={10} />}</span>;
      break;
    case 'project':
      body = <Icon name="folder" size={14} />;
      break;
    case 'attachment':
      body = <Icon name={LINK_ICON[hit.kind ?? 'link'] ?? 'link'} size={14} />;
      break;
    case 'inbox':
      body = <Icon name="inbox" size={14} />;
      break;
  }
  return (
    <span className="gp-tile" aria-hidden="true">
      {body}
    </span>
  );
}

export function Match({ text, term }: { text: string; term: string }) {
  const t = term.trim();
  const at = t ? text.toLowerCase().indexOf(t.toLowerCase()) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark className="gp-match">{text.slice(at, at + t.length)}</mark>
      {text.slice(at + t.length)}
    </>
  );
}

const STATUS_LABEL: Record<string, string> = { todo: 'To do', doing: 'Doing', review: 'In review', done: 'Done', cancelled: 'Cancelled' };

export function StatusPill({ hit, always }: { hit: SearchHit; always?: boolean }) {
  const s = hit.type === 'todo' ? (hit.done ? 'done' : 'todo') : hit.status;
  if (!s) return null;
  if (!always && s !== 'done' && s !== 'review') return null;
  if (hit.type !== 'task' && hit.type !== 'todo' && hit.type !== 'attachment') {
    if (!always) return null;
    const label = s === 'done' ? 'Done' : s === 'dropped' ? 'Dropped' : s === 'planned' ? 'Planned' : s === 'active' ? 'Active' : s === 'open' ? 'Open' : s;
    return <Chip tone={s === 'done' ? 'ok' : 'neutral'}>{label}</Chip>;
  }
  return <Chip tone={s === 'done' ? 'ok' : s === 'review' ? 'review' : 'neutral'}>{STATUS_LABEL[s] ?? s}</Chip>;
}
