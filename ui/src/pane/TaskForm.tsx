import type { ReactNode } from 'react';
import type { ProjectTree } from '../api/types';
import { today } from '../app/today';
import { newKey, type FormDep, type TaskFormValues } from '../lib/taskSave';
import { Button, DateField, Segmented, Select } from '../ui';
import { addDays, lengthDays } from './dates';
import { areaOptions, depItems, DepChips, EXECUTORS, LengthPicker, milestoneOptions, PRIORITIES, Row, TitleField, type DepTarget } from './Details';
import { AddLink, DraftLinks } from './Links';
import { MilestonePopover } from './MilestonePopover';
import { RichText } from './RichText';
import { DraftTodos } from './Todos';
import './task-pane.css';

/**
 * The task form, shared by New task and Edit task: the same header slot, title field, rows (Milestone, Area, Start,
 * End, Length, Priority, Done by, Depends on), Context, To-dos and footer (Cancel + the primary button).
 * It is controlled: the caller owns `values` and decides what Submit does. `body` replaces the fields (New task in a
 * project with no milestone) and hides the primary button.
 */
export function TaskForm({
  label,
  header,
  slug,
  tree,
  values: v,
  onChange,
  depTargets,
  onLength,
  addArea,
  weekStart,
  submitLabel,
  canSubmit,
  onSubmit,
  onCancel,
  error,
  autoFocus,
  body,
  datesRequired = true,
}: {
  label: string;
  header: ReactNode;
  slug: string;
  tree: ProjectTree | undefined;
  values: TaskFormValues;
  onChange: (patch: Partial<TaskFormValues>) => void;
  depTargets: (DepTarget & { group: string })[];
  /** Length presets; by default they set End = Start + n − 1. */
  onLength?: (days: number) => void;
  addArea: (name: string) => Promise<string>;
  weekStart: 'mon' | 'sun';
  submitLabel: string;
  canSubmit: boolean;
  onSubmit: () => void;
  onCancel: () => void;
  error?: string | null;
  autoFocus?: boolean;
  body?: ReactNode;
  datesRequired?: boolean;
}) {
  const { start, end } = v;
  // Moving the start moves the whole task (the length is kept); the end only changes the length.
  const moveStart = (s: string) => onChange({ start: s, end: start && end ? addDays(s, lengthDays(start, end) - 1) : end || s });
  const setEnd = (e: string) => onChange({ start: start || e, end: e });
  const pickLength = (n: number) => {
    const s = start || addDays(today(), 1);
    onChange({ start: s, end: addDays(s, n - 1) });
  };
  const showDeps = v.deps.length > 0 || depTargets.length > 0;
  const colorOf = (id: string) => tree?.milestones.find((m) => m.id === id || m.tasks.some((t) => t.id === id))?.color;

  return (
    <section
      className="gp-tp gp-tp--form"
      aria-label={label}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.defaultPrevented) {
          e.preventDefault();
          if (canSubmit) onSubmit();
        }
      }}
    >
      {header}

      {body ?? (
        <>
          <TitleField
            value={v.title}
            autoFocus={autoFocus}
            onChange={(title) => onChange({ title })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (canSubmit) onSubmit();
              }
            }}
          />

          <section className="gp-tp__grid" aria-label="Details">
            <Row label="Milestone">
              <Select
                label="Milestone"
                value={v.milestone}
                onChange={(milestone) => onChange({ milestone })}
                options={milestoneOptions(tree)}
                addPopover={({ anchor, close, select }) => <MilestonePopover slug={slug} tree={tree} anchor={anchor} onClose={close} onCreated={select} />}
              />
            </Row>
            <Row label="Area">
              <Select label="Area" value={v.area} onChange={(area) => onChange({ area })} options={areaOptions(tree?.project.areas ?? [])} onAdd={addArea} addPlaceholder="New area name" />
            </Row>
            <Row label="Start">
              <DateField label="Start" value={start} onChange={moveStart} required={datesRequired} weekStart={weekStart} />
            </Row>
            <Row label="End">
              <DateField label="End" value={end} onChange={setEnd} required={datesRequired} min={start || undefined} weekStart={weekStart} />
            </Row>
            <Row label="Length">
              <LengthPicker value={start && end ? lengthDays(start, end) : null} onChange={onLength ?? pickLength} />
            </Row>
            <Row label="Priority">
              <Segmented label="Priority" options={PRIORITIES} value={v.priority} onChange={(priority) => onChange({ priority })} />
            </Row>
            <Row label="Done by">
              <Segmented label="Done by" options={EXECUTORS} value={v.executor} onChange={(executor) => onChange({ executor })} />
            </Row>
            {showDeps && (
              <Row label="Depends on" top>
                <DepChips
                  deps={v.deps.map((d) => ({ ...d, color: d.color ?? colorOf(d.id) }))}
                  onRemove={(key) => onChange({ deps: v.deps.filter((d) => d.key !== key) })}
                  addLabel="Add dependency"
                  items={depItems(depTargets, (t) => onChange({ deps: [...v.deps, { key: newKey('dep'), kind: t.kind, id: t.id, title: t.title, color: t.color } satisfies FormDep] }))}
                />
              </Row>
            )}
          </section>

          <section className="gp-tp__sec" aria-label="Context">
            <h3 className="gp-tp__h">Context</h3>
            <RichText label="Context" placeholder="What is this about? Links, notes, constraints…" value={v.description} onChange={(description) => onChange({ description })} />
            <div className="gp-tp__links">
              <DraftLinks items={v.links} onRemove={(key) => onChange({ links: v.links.filter((l) => l.key !== key) })} />
              <AddLink onAdd={(url) => onChange({ links: [...v.links, { key: newKey('link'), url }] })} />
            </div>
          </section>

          <section className="gp-tp__sec" aria-label="To-do">
            <h3 className="gp-tp__h">To-dos</h3>
            <DraftTodos items={v.todos} onChange={(todos) => onChange({ todos })} />
          </section>
        </>
      )}

      <footer className="gp-tp__foot gp-tp__foot--form">
        {error && (
          <p className="gp-tp__form-error" role="alert">
            {error}
          </p>
        )}
        <Button variant="secondary" label="Cancel" onClick={onCancel} />
        {!body && <Button variant="primary" label={submitLabel} onClick={onSubmit} disabled={!canSubmit} />}
      </footer>
    </section>
  );
}
