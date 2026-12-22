import { fmtActor, fmtStamp } from '../../lib/format';
import type { useDateTimePrefs } from '../../lib/useDateTimePrefs';
import { Button, Chip, type LeaveState } from '../../ui';
import { ItemActions, type InboxEntry } from './ItemActions';

export interface InboxRowProps {
  item: InboxEntry;
  state: LeaveState;
  selected: boolean;
  now: Date;
  prefs: ReturnType<typeof useDateTimePrefs>;
  onOpen: () => void;
  onDismiss: () => void;
  onMakeTask: (slug: string, milestoneId: string) => void;
  onAddTodo: (taskId: string) => void;
}

const keepHeight = (el: HTMLLIElement | null) => el?.style.setProperty('--gp-leaveH', `${el.offsetHeight}px`);

export function InboxRow({ item, state, selected, now, prefs, onOpen, onDismiss, onMakeTask, onAddTodo }: InboxRowProps) {
  return (
    <li
      id={`gp-inbox-${item.id}`}
      ref={state === 'closing' ? keepHeight : undefined}
      className={`gp-leave gp-inbox__row${selected ? ' is-selected' : ''}`}
      data-state={state}
      inert={state === 'closing' || undefined}
      aria-current={selected || undefined}
    >
      <button type="button" className="gp-inbox__text" onClick={onOpen}>
        <span className="gp-inbox__title">
          <span className="gp-inbox__body" dir="auto" title={item.title}>
            {item.title}
          </span>
          {item.demo && <Chip tone="accent">Demo</Chip>}
          {item.lines > 1 && <span className="gp-inbox__more">{item.lines - 1} more {item.lines === 2 ? 'line' : 'lines'}</span>}
        </span>
        <span className="gp-inbox__meta">{`${fmtActor(item.by)} · ${fmtStamp(item.at, now, prefs)}`}</span>
      </button>
      <ItemActions item={item} onMakeTask={onMakeTask} onAddTodo={onAddTodo} />
      <Button variant="icon" className="gp-inbox__dismiss" icon="trash" label="Dismiss" tooltip="Dismiss" onClick={onDismiss} />
    </li>
  );
}
