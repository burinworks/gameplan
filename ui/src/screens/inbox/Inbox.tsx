import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearch as useUrlSearch } from 'wouter';
import { useInbox } from '../../api/hooks';
import { paths } from '../../app/routes';
import { useShortcut } from '../../app/shortcuts';
import { useDateTimePrefs } from '../../lib/useDateTimePrefs';
import { useCaptureField } from '../../lib/useCaptureField';
import { CaptureInput, EmptyState, MOTION, Page, Undo, useLeavingList } from '../../ui';
import { InboxPeek } from './InboxPeek';
import { InboxRow } from './InboxRow';
import { ItemActions, type InboxEntry } from './ItemActions';
import { useInboxTriage } from './useInboxTriage';
import './inbox.css';

const MINUTE = 60_000;

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), MINUTE);
    return () => clearInterval(t);
  }, []);
  return now;
}

const inMenuOrDialog = () => !!(document.activeElement as HTMLElement | null)?.closest?.('[role="menu"], [role="dialog"]');

export function Inbox() {
  const [, navigate] = useLocation();
  const inbox = useInbox();
  const capture = useCaptureField();
  const triage = useInboxTriage();
  const captureRef = useRef<HTMLTextAreaElement>(null);
  const [selId, setSelId] = useState<string | null>(null);
  const [peekId, setPeekId] = useState<string | null>(null);
  const prefs = useDateTimePrefs();
  const now = useNow();

  const items = useMemo(() => inbox.data?.items ?? [], [inbox.data]);
  const rows = useLeavingList(items, (i) => i.id, MOTION.d1 + MOTION.d2, !inbox.isPending);
  const selIndex = items.findIndex((i) => i.id === selId);
  const sel = selIndex >= 0 ? selId : null;
  const peekItem = items.find((i) => i.id === peekId);

  const doTriage = (id: string, to: Parameters<typeof triage.run>[1], message: string) => {
    if (id === peekId) setPeekId(null);
    triage.run(id, to, message);
  };
  const dismiss = (id: string) => doTriage(id, { as: 'dismiss' }, 'Dismissed');
  const makeTask = (it: InboxEntry) => (slug: string, milestoneId: string) =>
    navigate(paths.newTask(slug, { milestoneId, inboxId: it.id, ...(it.lines > 1 ? {} : { title: it.text }) }));
  const addTodo = (it: InboxEntry) => (taskId: string) => doTriage(it.id, { as: 'todo', taskId }, it.lines > 1 ? 'Added as to-dos' : 'Added as to-do');

  const move = (d: number) => {
    if (items.length === 0) return;
    const next = selIndex < 0 ? (d > 0 ? 0 : items.length - 1) : Math.min(items.length - 1, Math.max(0, selIndex + d));
    setSelId(items[next]!.id);
  };
  const idle = () => peekItem === undefined && !inMenuOrDialog();
  const onSel = () => idle() && sel !== null;
  useShortcut('arrowdown', () => move(1), { when: idle });
  useShortcut('arrowup', () => move(-1), { when: idle });
  useShortcut('t', () => document.querySelector<HTMLButtonElement>(`#gp-inbox-${sel} .gp-inbox__make`)?.click(), { when: onSel });
  useShortcut('d', () => sel && dismiss(sel), { when: onSel });
  useShortcut(' ', () => setPeekId(sel), { when: onSel });

  const wanted = new URLSearchParams(useUrlSearch()).get('item');
  useEffect(() => {
    if (!wanted || !items.some((i) => i.id === wanted)) return;
    setSelId(wanted);
    requestAnimationFrame(() => document.getElementById(`gp-inbox-${wanted}`)?.scrollIntoView?.({ block: 'center' }));
  }, [wanted, items]);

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
      {triage.undo && <Undo key={triage.undo.id} message={triage.undo.message} onUndo={triage.undoLast} onExpire={triage.clearUndo} />}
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
            <InboxRow
              key={it.id}
              item={it}
              state={state}
              selected={it.id === sel}
              now={now}
              prefs={prefs}
              onOpen={() => setPeekId(it.id)}
              onDismiss={() => dismiss(it.id)}
              onMakeTask={makeTask(it)}
              onAddTodo={addTodo(it)}
            />
          ))}
        </ul>
      )}
      {peekItem && (
        <InboxPeek item={peekItem} onClose={() => setPeekId(null)} actions={<ItemActions item={peekItem} onMakeTask={makeTask(peekItem)} onAddTodo={addTodo(peekItem)} />} />
      )}
    </Page>
  );
}
