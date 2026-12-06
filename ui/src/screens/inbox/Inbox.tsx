import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useLocation, useSearch as useUrlSearch } from 'wouter';
import { useInbox, useProjects, useRevert, useSearch, useTriage, type TriageTarget } from '../../api/hooks';
import { undoStack } from '../../api/live';
import { paths } from '../../app/routes';
import { useShortcut } from '../../app/shortcuts';
import { fmtActor, fmtStamp } from '../../lib/format';
import { useDateTimePrefs } from '../../lib/useDateTimePrefs';
import { useCaptureField } from '../../lib/useCaptureField';
import { Button, CaptureInput, EmptyState, Field, MOTION, Page, Swatch, Undo, useLeavingList } from '../../ui';
import { InboxPeek } from './InboxPeek';
import './inbox.css';
import { useKeepInView } from '../../ui/keepInView';

const MAX_TODO_LINES = 20;

type Where = 'row' | 'peek';
type OpenMenu = { id: string; kind: 'task' | 'todo'; where: Where } | null;

function Popover({
  label,
  onClose,
  search,
  children,
}: {
  label: string;
  onClose: () => void;
  search?: { value: string; onChange: (v: string) => void; label: string };
  children: React.ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  useKeepInView(box);

  useEffect(() => {
    const el = box.current;
    if (!el || (el.contains(document.activeElement) && document.activeElement !== el)) return;
    (el.querySelector<HTMLElement>(search ? 'input' : '[role="menuitem"]') ?? el).focus();
  });

  useEffect(() => {
    const down = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', down);
    return () => document.removeEventListener('mousedown', down);
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    const items = [...(box.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[i < 0 ? 0 : (i + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (i <= 0 && search) box.current?.querySelector<HTMLElement>('input')?.focus();
      else items[(i - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Tab') onClose();
  };

  return (
    <div ref={box} className="gp-inbox__menu" role="menu" aria-label={label} tabIndex={-1} onKeyDown={onKeyDown}>
      {search && <Field value={search.value} onChange={search.onChange} label={search.label} placeholder="Search tasks" />}
      {children}
    </div>
  );
}

function MilestoneMenu({ onPick, onClose }: { onPick: (slug: string, milestoneId: string) => void; onClose: () => void }) {
  const { data = [] } = useProjects('active');
  const groups = data.filter((p) => p.milestones.some((m) => m.status !== 'done'));
  return (
    <Popover label="Make task in" onClose={onClose}>
      {groups.length === 0 && <div className="gp-inbox__none">No open milestones</div>}
      {groups.map((p) => (
        <div key={p.slug} role="group" aria-label={p.name}>
          <div className="gp-inbox__group" dir="auto">
            <Swatch color={p.color} />
            {p.name}
          </div>
          {p.milestones
            .filter((m) => m.status !== 'done')
            .map((m) => (
              <button key={m.id} type="button" role="menuitem" tabIndex={-1} className="gp-menu__item" onClick={() => onPick(p.slug, m.id)}>
                <span dir="auto">{m.name}</span>
              </button>
            ))}
        </div>
      ))}
    </Popover>
  );
}

function TaskMenu({ onPick, onClose }: { onPick: (taskId: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const { data = [] } = useSearch(q, { type: 'task' });
  const hits = data.filter((h) => h.type === 'task');
  return (
    <Popover label="Add as to-do to" onClose={onClose} search={{ value: q, onChange: setQ, label: 'Find a task' }}>
      {q.trim() !== '' && hits.length === 0 && <div className="gp-inbox__none">No matching tasks</div>}
      {hits.map((h) => (
        <button key={h.id} type="button" role="menuitem" tabIndex={-1} className="gp-menu__item gp-inbox__hit" title={h.path} onClick={() => onPick(h.id)}>
          <span dir="auto">{h.title}</span>
          <span className="gp-inbox__path" dir="auto">
            {h.path.split(' › ').slice(0, -1).join(' › ')}
          </span>
        </button>
      ))}
    </Popover>
  );
}

export function Inbox() {
  const qc = useQueryClient();
  const [, navigate] = useLocation();
  const inbox = useInbox();
  const capture = useCaptureField();
  const triage = useTriage();
  const revert = useRevert();
  const captureRef = useRef<HTMLTextAreaElement>(null);
  const [open, setOpen] = useState<OpenMenu>(null);
  const [selId, setSelId] = useState<string | null>(null);
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [undo, setUndo] = useState<{ message: string; id: string } | null>(null);
  const [peekId, setPeekId] = useState<string | null>(null);
  const prefs = useDateTimePrefs();

  const items = useMemo(() => (inbox.data?.items ?? []).filter((i) => !gone.has(i.id)), [inbox.data, gone]);
  const rows = useLeavingList(items, (i) => i.id, MOTION.d1 + MOTION.d2, !inbox.isPending);
  const now = new Date();

  const refresh = () => void qc.invalidateQueries({ queryKey: ['inbox'] });

  const peekItem = peekId ? items.find((i) => i.id === peekId) : undefined;

  const doTriage = (id: string, to: TriageTarget, message: string) => {
    setOpen(null);
    if (id === peekId) setPeekId(null);
    triage.mutate(
      { id, to },
      {
        onSuccess: () => {
          setGone((g) => new Set(g).add(id));
          setUndo({ message, id });
          refresh();
        },
      },
    );
  };

  const makeTask = (id: string, slug: string, milestoneId: string, title: string | undefined) => {
    setOpen(null);
    navigate(paths.newTask(slug, { milestoneId, inboxId: id, ...(title ? { title } : {}) }));
  };

  const onUndo = () => {
    const id = undo?.id;
    setUndo(null);
    if (!id) return;
    void undoStack.waitFor((e) => e.kind === 'triaged' && e.entityId === id).then((eventId) => {
      if (!eventId) return;
      revert.mutate(eventId, {
        onSuccess: () => {
          setGone((g) => {
            const n = new Set(g);
            n.delete(id);
            return n;
          });
          refresh();
        },
      });
    });
  };

  const toggle = (id: string, kind: 'task' | 'todo', where: Where) => setOpen(open?.id === id && open.kind === kind && open.where === where ? null : { id, kind, where });
  const isOpen = (id: string, kind: 'task' | 'todo', where: Where) => open?.id === id && open.kind === kind && open.where === where;

  const actions = (it: (typeof items)[number], where: Where) => {
    const many = it.lines > 1;
    return (
      <>
        <div className="gp-inbox__anchor">
          <Button variant="primary" className="gp-inbox__btn" label="Make task" onClick={() => toggle(it.id, 'task', where)} />
          {isOpen(it.id, 'task', where) && <MilestoneMenu onPick={(slug, mid) => makeTask(it.id, slug, mid, many ? undefined : it.text)} onClose={() => setOpen(null)} />}
        </div>
        <div className="gp-inbox__anchor">
          <button
            type="button"
            className="gp-btn gp-btn--quiet gp-inbox__btn gp-inbox__todo"
            hidden={it.lines > MAX_TODO_LINES || undefined}
            onClick={() => toggle(it.id, 'todo', where)}
          >
            <span>{many ? 'Add as to-dos' : 'Add as to-do'}</span>
            <span className="gp-inbox__sizer" aria-hidden="true">
              Add as to-dos
            </span>
          </button>
          {isOpen(it.id, 'todo', where) && (
            <TaskMenu onPick={(taskId) => doTriage(it.id, { as: 'todo', taskId }, many ? 'Added as to-dos' : 'Added as to-do')} onClose={() => setOpen(null)} />
          )}
        </div>
      </>
    );
  };

  const selIndex = items.findIndex((i) => i.id === selId);
  const move = (d: number) => {
    if (items.length === 0) return;
    const next = selIndex < 0 ? (d > 0 ? 0 : items.length - 1) : Math.min(items.length - 1, Math.max(0, selIndex + d));
    setSelId(items[next]!.id);
  };
  const idle = () => open === null && peekId === null;
  useShortcut('arrowdown', () => move(1), { when: idle });
  useShortcut('arrowup', () => move(-1), { when: idle });
  useShortcut('t', () => selId && selIndex >= 0 && setOpen({ id: selId, kind: 'task', where: 'row' }), { when: () => idle() && selIndex >= 0 });
  useShortcut('d', () => selId && doTriage(selId, { as: 'dismiss' }, 'Dismissed'), { when: () => idle() && selIndex >= 0 });
  useShortcut(' ', () => selId && setPeekId(selId), { when: () => idle() && selIndex >= 0 });

  const wanted = new URLSearchParams(useUrlSearch()).get('item');
  useEffect(() => {
    if (!wanted || !items.some((i) => i.id === wanted)) return;
    setSelId(wanted);
    requestAnimationFrame(() => document.getElementById(`gp-inbox-${wanted}`)?.scrollIntoView?.({ block: 'center' }));
  }, [wanted, items]);

  useEffect(() => {
    if (selId && selIndex < 0) setSelId(null);
  }, [selId, selIndex]);

  useEffect(() => {
    if (peekId && !peekItem) setPeekId(null);
  }, [peekId, peekItem]);

  return (
    <Page title="Inbox" count={items.length} roomy label="Inbox" className="gp-inbox" bodyClassName="gp-inbox__page">
      <div className="gp-inbox__capture">
        <CaptureInput
          variant="inline"
          value={capture.text}
          onChange={capture.setText}
          onSubmit={() => void capture.submit()}
          label="Capture"
          icon="inbox"
          submitHint="Add"
          placeholder="Capture a thought, task or link…"
          inputRef={captureRef}
        />
      </div>
      {undo && <Undo key={undo.id} message={undo.message} onUndo={onUndo} onExpire={() => setUndo(null)} />}
      {rows.length === 0 && !inbox.isPending ? (
        <EmptyState
          icon="inbox"
          title="Inbox is empty"
          hint="Things you capture on Home, or that agents capture, land here until you triage them."
          action={{ label: 'Capture something', onClick: () => captureRef.current?.focus() }}
        />
      ) : (
        <ul className="gp-inbox__list">
          {rows.map(({ item: it, state }) => (
            <li key={it.id} className="gp-leave" data-state={state} inert={state === 'closing' || undefined} aria-current={it.id === selId || undefined}>
              <div className="gp-leave__clip">
                <div id={`gp-inbox-${it.id}`} className={`gp-inbox__row${it.id === selId ? ' is-selected' : ''}${open?.id === it.id ? ' is-open' : ''}`}>
                  <button type="button" className="gp-inbox__text" onClick={() => setPeekId(it.id)}>
                    <span className="gp-inbox__title">
                      <span className="gp-inbox__body" dir="auto" title={it.title}>
                        {it.title}
                      </span>
                      {it.lines > 1 && <span className="gp-inbox__more">{it.lines - 1} more {it.lines === 2 ? 'line' : 'lines'}</span>}
                    </span>
                    <span className="gp-inbox__meta">{`${fmtActor(it.by)} · ${fmtStamp(it.at, now, prefs)}`}</span>
                  </button>
                  <div className="gp-inbox__actions">
                    {actions(it, 'row')}
                    <Button variant="icon" className="gp-inbox__dismiss" icon="trash" label="Dismiss" tooltip="Dismiss" onClick={() => doTriage(it.id, { as: 'dismiss' }, 'Dismissed')} />
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {peekItem && <InboxPeek item={peekItem} onClose={() => setPeekId(null)} actions={actions(peekItem, 'peek')} />}
    </Page>
  );
}
