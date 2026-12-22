import { useRef, useState, type MouseEvent } from 'react';
import { useAttach, useDetach, useUpdateAttachment } from '../api/hooks';
import type { Attachment } from '../api/types';
import { fmtActor } from '../lib/format';
import { isTauri, native } from '../shell/native';
import { Chip, Icon, removeWithUndo, Tooltip, usePendingRemovals, type IconName } from '../ui';
import { toast } from '../ui/toast';
import { PaneIcon } from './icons';

const ICON: Record<Attachment['kind'], IconName> = { commit: 'commit', pr: 'pr', file: 'file', link: 'link', note: 'file', ticket: 'ticket' };

function host(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export const normaliseUrl = (v: string) => (/^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`);

export const isFileUrl = (url: string) => /^(\/|~\/|file:\/\/)/.test(url);
const OUTSIDE = /^(https?:\/\/|mailto:)/i;

export function openAttachment(e: MouseEvent, url: string): void {
  if (isFileUrl(url)) {
    e.preventDefault();
    if (!isTauri()) {
      toast({ message: 'Files open from the Gameplan app' });
      return;
    }
    void native.openFile(url).then((r) => {
      if (r === null) toast({ message: "Couldn't find that file" });
    });
    return;
  }
  if (isTauri() && OUTSIDE.test(url)) {
    e.preventDefault();
    void native.openUrl(url);
  }
}

const sha = (a: Attachment) => (a.ref ?? a.url.split('/').pop() ?? a.url).slice(0, 7);
const fileName = (a: Attachment) => a.url.replace(/[?#].*$/, '').split('/').pop() || a.url;

function labelOf(a: Attachment): string {
  if (a.kind === 'commit') return a.title ?? sha(a);
  if (a.kind === 'pr' || a.kind === 'ticket') return a.title ?? a.ref ?? a.url;
  if (a.kind === 'file' || a.kind === 'note') return a.title ?? fileName(a);
  return a.title && a.title !== a.url ? a.title : host(a.url);
}

function metaOf(a: Attachment): string {
  const by = a.actor ? fmtActor(a.actor) : null;
  const parts: string[] = [];
  if (a.kind === 'pr') {
    parts.push(a.ref ? `PR ${a.ref}` : 'PR');
    if (a.state) parts.push(a.state);
    else if (by) parts.push(by);
    return parts.join(' · ');
  }
  if (a.kind === 'commit') parts.push(sha(a));
  else if (a.kind === 'ticket') parts.push(a.ref ?? 'Ticket');
  else if (a.kind === 'file' || a.kind === 'note') parts.push('File');
  else parts.push(host(a.url));
  if (by) parts.push(by);
  return parts.join(' · ');
}

export function LinkChips({ items }: { items: Attachment[] }) {
  return (
    <ul className="gp-links gp-links--chips">
      {items.map((a) => (
        <li key={a.id} className="gp-links__row">
          <Icon name={ICON[a.kind]} size={12} />
          <a className={`gp-links__label${a.kind === 'commit' && !a.title ? ' is-mono' : ''}`} href={a.url} target="_blank" rel="noreferrer" onClick={(e) => openAttachment(e, a.url)} dir="auto" title={a.url}>
            {labelOf(a)}
          </a>
        </li>
      ))}
    </ul>
  );
}

function EditLink({ a, onDone }: { a: Attachment; onDone: () => void }) {
  const update = useUpdateAttachment();
  const [title, setTitle] = useState(a.title ?? '');
  const [url, setUrl] = useState(a.url);
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      e.stopPropagation();
      const patch: { title?: string | null; url?: string } = {};
      const t = title.trim();
      if (t !== (a.title ?? '')) patch.title = t || null;
      const u = url.trim();
      if (u && normaliseUrl(u) !== a.url) patch.url = normaliseUrl(u);
      if (Object.keys(patch).length) update.mutate({ id: a.id, patch });
      onDone();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onDone();
    }
  };
  return (
    <li className="gp-links__edit">
      <input className="gp-pane__input gp-links__field is-title" dir="auto" aria-label="Link title" placeholder={labelOf(a)} autoFocus value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={keys} />
      <input className="gp-pane__input gp-links__field is-url" dir="auto" aria-label="Link URL" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={keys} />
    </li>
  );
}

export function Links({ items, editable, noun = 'Link', label }: { items: Attachment[]; editable?: boolean; noun?: string; label?: string }) {
  const detach = useDetach();
  const [editing, setEditing] = useState<string | null>(null);
  const pending = usePendingRemovals();

  return (
    <ul className="gp-links" aria-label={label}>
      {items.map((a) => {
        if (pending.has(a.id)) return null;
        if (editing === a.id) return <EditLink key={a.id} a={a} onDone={() => setEditing(null)} />;
        const label = labelOf(a);
        return (
          <li key={a.id} className="gp-links__row">
            <span className="gp-links__icon">
              <Icon name={ICON[a.kind]} size={14} />
            </span>
            <span className="gp-links__text">
              <a className="gp-links__label" href={a.url} target="_blank" rel="noreferrer" onClick={(e) => openAttachment(e, a.url)} dir="auto" title={a.url}>
                {label}
              </a>
              <span className="gp-links__meta">{metaOf(a)}</span>
            </span>
            {a.kind === 'pr' && a.state && !editable && <Chip tone={a.state === 'merged' ? 'ok' : 'neutral'}>{a.state}</Chip>}
            {editable && (
              <span className="gp-links__acts">
                <Tooltip label="Edit">
                  <button type="button" className="gp-links__act" aria-label={`Edit ${label}`} onClick={() => setEditing(a.id)}>
                    <PaneIcon name="pencil" size={12} />
                  </button>
                </Tooltip>
                <Tooltip label="Remove">
                  <button type="button" className="gp-links__act" aria-label={`Remove ${label}`} onClick={() => removeWithUndo(a.id, `${noun} removed`, () => detach.mutate(a.id))}>
                    <PaneIcon name="trash" size={12} />
                  </button>
                </Tooltip>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function AddLinkField({ taskId, role, placeholder }: { taskId: string; role: 'context' | 'deliverable'; placeholder: string }) {
  const attach = useAttach();
  const [url, setUrl] = useState('');
  return (
    <label className="gp-links__addfield">
      <Icon name="link" size={12} />
      <input
        dir="auto"
        aria-label={role === 'deliverable' ? 'Add a deliverable' : 'Add a link'}
        placeholder={placeholder}
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault();
            e.stopPropagation();
            const v = url.trim();
            if (!v) return;
            attach.mutate({ taskId, role, url: normaliseUrl(v) });
            setUrl('');
          } else if (e.key === 'Escape' && url) {
            e.stopPropagation();
            setUrl('');
          }
        }}
      />
    </label>
  );
}

export function DraftLinks({ items, onRemove }: { items: { key: string; url: string; label?: string | null }[]; onRemove: (key: string) => void }) {
  return (
    <ul className="gp-links gp-links--chips">
      {items.map((l) => {
        const label = l.label && l.label !== l.url ? l.label : host(l.url);
        return (
          <li key={l.key} className="gp-links__row">
            <Icon name="link" size={12} />
            <span className="gp-links__label" dir="auto" title={l.url}>
              {label}
            </span>
            <button type="button" className="gp-links__x" aria-label={`Remove ${label}`} onClick={() => onRemove(l.key)}>
              <Icon name="close" size={11} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function AddLink({ onAdd }: { onAdd: (url: string) => void }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const cancelled = useRef(false);
  if (!open)
    return (
      <button
        type="button"
        className="gp-links__add"
        onClick={() => {
          cancelled.current = false;
          setOpen(true);
        }}
      >
        <Icon name="plus" size={12} />
        Link
      </button>
    );
  const done = () => {
    const v = url.trim();
    if (v && !cancelled.current) onAdd(normaliseUrl(v));
    setUrl('');
    setOpen(false);
  };
  return (
    <input
      className="gp-links__input"
      aria-label="Link address"
      placeholder="Paste a link"
      autoFocus
      value={url}
      onChange={(e) => setUrl(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          done();
        } else if (e.key === 'Escape') {
          e.stopPropagation();
          cancelled.current = true;
          setUrl('');
          setOpen(false);
        }
      }}
    />
  );
}
