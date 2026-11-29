import { Fragment, useEffect, useRef, useState } from 'react';
import { useAddTodos, usePatchTodo, useRemoveTodo, useReorder } from '../api/hooks';
import type { TreeTodo } from '../api/types';
import { newKey, type FormTodo } from '../lib/taskSave';
import { afterForSlot, arrange, firstBlockedStage, todoLevels, todoStages, type Slot } from '../lib/todoStages';
import { Button, Checkbox, Icon, Menu, Undo } from '../ui';
import { PaneIcon } from './icons';
import { useRowDrag } from './useRowDrag';

/** The last row of both lists: a dashed box and a borderless input. Enter adds and keeps the focus here. */
function AddRow({ onAdd, inputRef }: { onAdd: (title: string) => void; inputRef?: React.Ref<HTMLInputElement> }) {
  const [text, setText] = useState('');
  return (
    <li className="gp-todo gp-todo--add">
      <span className="gp-todo__box is-dashed" aria-hidden="true" />
      <input
        ref={inputRef}
        className="gp-todo__input"
        dir="auto"
        aria-label="Add a to-do"
        placeholder="Add a to-do"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
          const title = text.trim();
          if (!title) return;
          e.preventDefault();
          e.stopPropagation(); // not a "create" shortcut
          setText('');
          onAdd(title);
        }}
      />
    </li>
  );
}

/** Inline rename: Enter saves, Esc or an empty value cancels, leaving saves. */
function RenameInput({ initial, onDone }: { initial: string; onDone: (title: string | null) => void }) {
  const [text, setText] = useState(initial);
  const done = useRef(false);
  const finish = (v: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(v);
  };
  return (
    <input
      className="gp-todo__input gp-todo__rename"
      dir="auto"
      aria-label="Rename to-do"
      autoFocus
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => finish(text.trim() || null)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault();
          e.stopPropagation();
          finish(text.trim() || null);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          finish(null);
        }
      }}
    />
  );
}

/** "Depends on…": the other to-dos as toggles; each toggle saves `after`. Done or Esc closes. */
function DependsOn({ todo, others, onClose }: { todo: TreeTodo; others: TreeTodo[]; onClose: () => void }) {
  const patch = usePatchTodo();
  const [after, setAfter] = useState<string[]>(todo.after ?? []);
  const toggle = (id: string) => {
    const next = after.includes(id) ? after.filter((x) => x !== id) : [...after, id];
    setAfter(next);
    patch.mutate({ id: todo.id, patch: { after: next } }, { onError: () => setAfter(after) });
  };
  return (
    <li
      className="gp-todo__deps"
      role="group"
      aria-label={`${todo.title} depends on`}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <span className="gp-todo__deps-label">Depends on</span>
      <div className="gp-todo__deps-list">
        {others.map((o) => (
          <button key={o.id} type="button" className="gp-todo__dep" aria-pressed={after.includes(o.id)} onClick={() => toggle(o.id)}>
            {after.includes(o.id) && <Icon name="check" size={11} />}
            <span dir="auto">{o.title}</span>
          </button>
        ))}
        {others.length === 0 && <span className="gp-tp__empty">No other to-dos</span>}
      </div>
      <Button variant="quiet" label="Done" onClick={onClose} />
    </li>
  );
}

/**
 * A task's to-dos, drawn in stages: one block per dependency level (see `todoStages`), blocks top to bottom with a
 * divider between them, the saved order inside a block. Any to-do whose dependencies are done can be ticked; one that
 * still waits looks dimmed. Drag (pointer or keyboard) reorders inside a block and moves across blocks: dropping into
 * block k makes the to-do wait for all of block k − 1 (block 0: for nothing), below the last block starts a new one.
 * A to-do can't go to or below the block of a to-do that waits for it. A refused write puts everything back.
 */
export function Todos({ taskId, todos, tone = 'ok', readOnly = false }: { taskId: string; todos: TreeTodo[]; tone?: 'ok' | 'review'; readOnly?: boolean }) {
  const patch = usePatchTodo();
  const add = useAddTodos();
  const remove = useRemoveTodo();
  const reorder = useReorder();
  const key = todos.map((t) => `${t.id}:${(t.after ?? []).join('|')}`).join(',');
  const [order, setOrder] = useState<string[]>(() => todos.map((t) => t.id));
  /** Dependencies set by a drop that the engine has not echoed back yet. */
  const [afterOver, setAfterOver] = useState<Record<string, string[]>>({});
  const [renaming, setRenaming] = useState<string | null>(null);
  const [linking, setLinking] = useState<string | null>(null);
  const [pending, setPending] = useState<string[]>([]);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const removeRef = useRef(remove.mutate);
  removeRef.current = remove.mutate;
  // Closing the pane while an Undo is showing still removes.
  useEffect(() => () => pendingRef.current.forEach((id) => removeRef.current(id)), []);
  useEffect(() => {
    setOrder(todos.map((t) => t.id));
    setAfterOver({});
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const byId = new Map(todos.map((t) => [t.id, t]));
  const rows = order.map((id) => byId.get(id)).filter((t): t is TreeTodo => !!t).map((t) => (afterOver[t.id] ? { ...t, after: afterOver[t.id]! } : t));
  const levels = todoLevels(rows);
  const stages = todoStages(rows, levels);

  const onDrop = ({ id, to, blocks }: { id: string; to: Slot; blocks: string[][] }) => {
    const prevOrder = order;
    const prevOver = afterOver;
    const flat = arrange(blocks, id, to).flat();
    const queue = [...flat];
    const movable = new Set(flat);
    const nextOrder = prevOrder.map((x) => (movable.has(x) ? queue.shift()! : x));
    const orderChanged = nextOrder.some((x, i) => x !== prevOrder[i]);
    const oldAfter = rows.find((t) => t.id === id)?.after ?? [];
    const fromBlock = blocks.findIndex((b) => b.includes(id));
    const newAfter = to.block === fromBlock ? oldAfter : afterForSlot(blocks, id, to.block);
    const afterChanged = to.block !== fromBlock;
    const rollback = () => {
      setOrder(prevOrder);
      setAfterOver(prevOver);
    };
    setOrder(nextOrder);
    if (afterChanged) setAfterOver({ ...prevOver, [id]: newAfter });
    void (async () => {
      if (afterChanged) {
        try {
          await patch.mutateAsync({ id, patch: { after: newAfter } });
        } catch {
          return rollback();
        }
      }
      if (!orderChanged) return;
      try {
        await reorder.mutateAsync({ entity: 'todo', ids: nextOrder });
      } catch {
        if (afterChanged) patch.mutate({ id, patch: { after: oldAfter } });
        rollback();
      }
    })();
  };

  /** A new to-do joins the last block: it waits for the block above it, like a drop there. */
  const addTodo = (title: string) => {
    const after = stages.length > 1 ? stages[stages.length - 2]!.map((t) => t.id) : [];
    add.mutate({ taskId, todos: [{ title }] }, { onSuccess: (made) => after.length && made[0] && patch.mutate({ id: made[0].id, patch: { after } }) });
  };

  const listRef = useRef<HTMLUListElement>(null);
  const drag = useRowDrag({
    listRef,
    attr: 'todo',
    label: (id) => byId.get(id)?.title ?? 'To-do',
    disabled: readOnly || renaming !== null || linking !== null,
    canDrop: (id, to) => to.block < firstBlockedStage(rows, levels, id),
    refusal: (id) => `${byId.get(id)?.title ?? 'This to-do'} can't go below a to-do that waits for it.`,
    onDrop,
  });

  const row = (t: TreeTodo, block: number) =>
    pending.includes(t.id) ? (
      <li key={t.id} className="gp-todo gp-todo--undo">
        <Undo
          message="To-do removed"
          onUndo={() => setPending((p) => p.filter((x) => x !== t.id))}
          onExpire={() => {
            setPending((p) => p.filter((x) => x !== t.id));
            remove.mutate(t.id);
          }}
        />
      </li>
    ) : (
      <Fragment key={t.id}>
        <li
          data-todo={t.id}
          data-block={block}
          className={`gp-todo is-${t.state}${drag.lifted === t.id ? ' is-lifted' : ''}${drag.lifted === t.id && drag.blocked ? ' is-blocked' : ''}${!readOnly ? ' is-movable' : ''}`}
          style={drag.styleOf(t.id)}
          onPointerDown={readOnly ? undefined : drag.onPointerDown(t.id)}
        >
          {!readOnly && (
            <button
              type="button"
              className="gp-todo__grip"
              data-drag-handle=""
              aria-label={`Reorder ${t.title}`}
              aria-describedby="gp-todo-drag-hint"
              aria-pressed={drag.lifted === t.id && drag.mode === 'keyboard' ? true : undefined}
              onKeyDown={drag.onHandleKeyDown(t.id)}
              onBlur={drag.onHandleBlur}
            >
              <GripIcon />
            </button>
          )}
          <Checkbox label={t.title} checked={t.done} state={readOnly ? 'locked' : t.state} tone={tone} onChange={(v) => patch.mutate({ id: t.id, patch: { done: v } })} />
          {renaming === t.id ? (
            <RenameInput
              initial={t.title}
              onDone={(title) => {
                setRenaming(null);
                if (title && title !== t.title) patch.mutate({ id: t.id, patch: { title } });
              }}
            />
          ) : (
            <span className="gp-todo__title" dir="auto">
              {t.title}
            </span>
          )}
          {!readOnly && (
            <span className="gp-todo__more">
              <Menu
                label="To-do actions"
                triggerClassName="gp-todo__menu"
                trigger={<Icon name="more" size={14} />}
                items={[
                  { label: 'Rename', leading: <PaneIcon name="pencil" />, onSelect: () => setRenaming(t.id) },
                  { label: 'Depends on…', leading: <Icon name="link" size={12} />, onSelect: () => setLinking(t.id) },
                  { label: 'Remove', danger: true, leading: <PaneIcon name="trash" />, onSelect: () => setPending((p) => [...p, t.id]) },
                ]}
              />
            </span>
          )}
        </li>
        {linking === t.id && <DependsOn todo={t} others={rows.filter((o) => o.id !== t.id)} onClose={() => setLinking(null)} />}
      </Fragment>
    );

  return (
    <>
      <ul ref={listRef} className={`gp-todos__list${drag.lifted ? ' is-dragging' : ''}${drag.blocked ? ' is-blocked' : ''}${drag.settling ? ' is-settling' : ''}`}>
        {stages.map((stage, b) => (
          <Fragment key={b}>
            {b > 0 && <li className="gp-todos__gap" aria-hidden="true" style={drag.gapStyleOf(b)} />}
            {stage.map((t) => row(t, b))}
          </Fragment>
        ))}
        {drag.newBlock && <li className="gp-todos__gap is-new" aria-hidden="true" style={drag.gapStyleOf(stages.length)} />}
        {!readOnly && <AddRow onAdd={addTodo} />}
      </ul>
      {!readOnly && (
        <>
          <span id="gp-todo-drag-hint" className="gp-sr">
            Drag to reorder or to move between blocks, or press Space to pick up, the arrow keys to move and Space to drop.
          </span>
          <span className="gp-sr" aria-live="assertive">
            {drag.said}
          </span>
        </>
      )}
    </>
  );
}

/** Six dots, the shared drag-handle glyph. */
function GripIcon() {
  return (
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
      <circle cx="9" cy="6" r="1.6" />
      <circle cx="15" cy="6" r="1.6" />
      <circle cx="9" cy="12" r="1.6" />
      <circle cx="15" cy="12" r="1.6" />
      <circle cx="9" cy="18" r="1.6" />
      <circle cx="15" cy="18" r="1.6" />
    </svg>
  );
}

/**
 * The task form's to-dos (New task and Edit task): one-line inputs, saved with the form, drawn in the same stages as
 * the To-dos tab. Enter goes to the add row, Backspace on an empty row removes it; a new to-do joins the last block.
 */
export function DraftTodos({ items, onChange }: { items: FormTodo[]; onChange: (items: FormTodo[]) => void }) {
  const list = useRef<HTMLUListElement>(null);
  const addInput = useRef<HTMLInputElement>(null);
  const focusRow = (i: number) => {
    const rows = list.current?.querySelectorAll<HTMLInputElement>('input.gp-todo__input[data-row]');
    (rows?.[i] ?? addInput.current)?.focus();
  };
  const stages = todoStages(items.map((t) => ({ ...t, id: t.key })));
  let n = 0;
  return (
    <ul className="gp-todos__list" ref={list}>
      {stages.map((stage, b) => (
        <Fragment key={b}>
          {b > 0 && <li className="gp-todos__gap" aria-hidden="true" />}
          {stage.map((t) => {
            const i = n++;
            return (
              <li key={t.key} className="gp-todo" data-block={b}>
                <span className="gp-todo__box" aria-hidden="true" />
                <input
                  className="gp-todo__input"
                  data-row={i}
                  dir="auto"
                  aria-label={`To-do ${i + 1}`}
                  value={t.title}
                  onChange={(e) => onChange(items.map((x) => (x.key === t.key ? { ...x, title: e.target.value } : x)))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      e.stopPropagation();
                      addInput.current?.focus();
                    } else if (e.key === 'Backspace' && t.title === '') {
                      e.preventDefault();
                      onChange(items.filter((x) => x.key !== t.key).map((x) => (x.after.includes(t.key) ? { ...x, after: x.after.filter((k) => k !== t.key) } : x)));
                      setTimeout(() => focusRow(i - 1), 0);
                    }
                  }}
                />
              </li>
            );
          })}
        </Fragment>
      ))}
      <AddRow inputRef={addInput} onAdd={(title) => onChange([...items, { key: newKey('todo'), title, after: stages.length > 1 ? stages[stages.length - 2]!.map((t) => t.key) : [] }])} />
    </ul>
  );
}
