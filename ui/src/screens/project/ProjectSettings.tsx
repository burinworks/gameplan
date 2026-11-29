import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'wouter';
import { api } from '../../api/client';
import { ApiError } from '../../api/client';
import { useConfigureProject, useCreateMilestone, useProject, useUpdateMilestone, type MilestoneBody } from '../../api/hooks';
import type { ConfigureProjectBody } from '../../api/hooks';
import type { Executor, Priority, ProjectTree, TreeMilestone } from '../../api/types';
import { useArchivedFlag } from '../../app/archived';
import { paths } from '../../app/routes';
import { useDraft } from '../../lib/draft';
import { Button, ColourPicker, DateField, Field, Icon, Page, Segmented } from '../../ui';
import { AUTO_ORDER } from '../../lib/palette';
import { nextColour, repoFields } from '../../sheets/NewProject';
import { DangerZone } from './DangerZone';
import './project-settings.css';

const PRIORITY: { value: Priority; label: string }[] = [
  { value: 'p1', label: 'P1' },
  { value: 'p2', label: 'P2' },
  { value: 'p3', label: 'P3' },
];
const EXECUTOR: { value: Executor; label: string }[] = [
  { value: 'manual', label: 'Me' },
  { value: 'ai', label: 'AI' },
  { value: 'together', label: 'Together' },
];

type AreaDraft = { id?: string; name: string; color?: string | null };

/** Fallback colour of an area without its own: the palette slot of its position (same as the task pane). */
const areaFallback = (i: number) => `var(--gp-p${(i % 8) + 1})`;

function SettingRow({ label, id, children }: { label: string; id?: string; children: ReactNode }) {
  return (
    <>
      <span className="ps-label" id={id}>
        {label}
      </span>
      <div className="ps-control">{children}</div>
    </>
  );
}

/** A settings panel; `disabled` (an archived project) turns every control in it off. */
function SetPanel({ title, className, aside, disabled, children }: { title: string; className?: string; aside?: ReactNode; disabled?: boolean; children: ReactNode }) {
  return (
    <section className={`ps-panel${className ? ` ${className}` : ''}`} aria-label={title}>
      <div className="ps-panel__head">
        <h2 className="ps-panel__title">{title}</h2>
        {aside}
      </div>
      <fieldset className="ps-fieldset" disabled={disabled}>
        {children}
      </fieldset>
    </section>
  );
}

/** Text field that saves on blur or Enter when the value changed; a refused save restores the server value. */
function TextSetting({
  label,
  value,
  onSave,
  nullable = true,
  placeholder,
}: {
  label: string;
  value: string;
  onSave: (v: string | null) => Promise<unknown>;
  nullable?: boolean;
  placeholder?: string;
}) {
  const d = useDraft(value, (v) => {
    const t = v.trim();
    // Nothing to send: put the server value back.
    if (t === value || (!t && !nullable)) return Promise.reject(new Error('nothing to save'));
    return onSave(t || null);
  });
  return (
    <div className="ps-text" onBlur={d.bind.onBlur} onFocus={d.bind.onFocus} onKeyDown={(e) => !e.nativeEvent.isComposing && d.bind.onKeyDown(e)}>
      <Field label={label} value={d.value} onChange={d.set} placeholder={placeholder} />
    </div>
  );
}

/** An area name that looks like plain text until hovered or focused, then edits in place. */
function InlineName({ label, value, onSave }: { label: string; value: string; onSave: (v: string) => Promise<unknown> }) {
  const d = useDraft(value, (v) => {
    const t = v.trim();
    return !t || t === value ? Promise.reject(new Error('nothing to save')) : onSave(t);
  });
  return (
    <input
      className="ps-area__input"
      dir="auto"
      aria-label={label}
      value={d.value}
      onChange={(e) => d.set(e.target.value)}
      onFocus={d.bind.onFocus}
      onBlur={d.bind.onBlur}
      onKeyDown={(e) => !e.nativeEvent.isComposing && d.bind.onKeyDown(e)}
    />
  );
}

/**
 * One milestone row: colour diamond (opens the picker), name, Start and Due. A refused date (start after due) shows the
 * engine's message under the row; the field keeps the server value.
 */
function MilestoneRow({ m, onSave }: { m: TreeMilestone; onSave: (patch: Partial<MilestoneBody>) => Promise<unknown> }) {
  const [error, setError] = useState<string | null>(null);
  const save = (patch: Partial<MilestoneBody>) =>
    onSave(patch).then(
      () => setError(null),
      (e: unknown) => {
        setError(e instanceof ApiError || e instanceof Error ? e.message : 'Could not save');
        throw e;
      },
    );
  const name = useDraft(m.name, (v) => {
    const t = v.trim();
    return !t || t === m.name ? Promise.reject(new Error('nothing to save')) : save({ name: t });
  });
  return (
    <div className={`ps-ms__item${m.status === 'done' ? ' is-done' : ''}`}>
      <div className="ps-ms__row">
        <span className="ps-ms__colour">
          <ColourPicker label={`Colour of ${m.name}`} caption="Milestone colour" value={m.color ?? AUTO_ORDER[0]!.hex} onChange={(color) => void save({ color }).catch(() => undefined)} />
        </span>
        <input
          className="ps-ms__name"
          dir="auto"
          aria-label={`Name of ${m.name}`}
          value={name.value}
          onChange={(e) => name.set(e.target.value)}
          onFocus={name.bind.onFocus}
          onBlur={name.bind.onBlur}
          onKeyDown={(e) => !e.nativeEvent.isComposing && name.bind.onKeyDown(e)}
        />
        <div className="ps-ms__date">
          <DateField label={`Start of ${m.name}`} value={m.start ?? ''} onChange={(start) => void save({ start }).catch(() => undefined)} />
        </div>
        <div className="ps-ms__date">
          <DateField label={`Due of ${m.name}`} value={m.due ?? ''} onChange={(due) => void save({ due }).catch(() => undefined)} />
        </div>
      </div>
      {error && (
        <p className="ps-ms__error" role="alert" dir="auto">
          {error}
        </p>
      )}
    </div>
  );
}

/** A colour swatch button that opens the shared 39-colour picker. */
export function ColourButton({ label, caption, value, onChange }: { label: string; caption: string; value: string; onChange: (hex: string) => void }) {
  return <ColourPicker label={label} caption={caption} value={value} onChange={onChange} />;
}

export function ProjectSettings({ slug }: { slug: string }) {
  const archived = useArchivedFlag(slug);
  const proj = useProject(slug, { archived });
  const configure = useConfigureProject();
  const updateMilestone = useUpdateMilestone({ inlineError: true });
  const createMilestone = useCreateMilestone();
  const qc = useQueryClient();
  const [newArea, setNewArea] = useState<string | null>(null);
  const [newMilestone, setNewMilestone] = useState<string | null>(null);
  const dragFrom = useRef<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const p = proj.data?.project;
  if (!p) return <section className="gp-page" aria-label="Project settings" />;
  const milestones = proj.data?.milestones ?? [];

  const save = (patch: ConfigureProjectBody) => configure.mutate({ slug, patch });
  const saveAsync = (patch: ConfigureProjectBody) => configure.mutateAsync({ slug, patch });

  /**
   * Area edits always start from the server's current list, never the cached one, so a quick second edit or an
   * agent's change in between can't drop an area. Edits run one after another.
   */
  const editAreas = (change: (list: AreaDraft[]) => AreaDraft[] | null): Promise<unknown> => {
    const run = queue.current.then(async () => {
      const fresh = await qc.fetchQuery({ queryKey: ['project', slug], queryFn: () => api<ProjectTree>('GET', `/api/projects/${encodeURIComponent(slug)}`), staleTime: 0 });
      const next = change(fresh.project.areas.map((a) => ({ id: a.id, name: a.name, color: a.color })));
      if (!next) return;
      await saveAsync({ areas: next });
      await qc.invalidateQueries({ queryKey: ['project', slug] });
    });
    queue.current = run.catch(() => undefined);
    return run;
  };
  const quiet = (pr: Promise<unknown>) => void pr.catch(() => undefined);
  const move = (id: string, toId: string | null, delta = 0) =>
    quiet(
      editAreas((list) => {
        const from = list.findIndex((a) => a.id === id);
        const to = toId ? list.findIndex((a) => a.id === toId) : from + delta;
        if (from < 0 || to < 0 || to >= list.length || from === to) return null;
        const [item] = list.splice(from, 1);
        list.splice(to, 0, item!);
        return list;
      }),
    );
  const rename = (id: string, name: string) => editAreas((list) => list.map((a) => (a.id === id ? { ...a, name } : a)));
  const recolour = (id: string, color: string) => quiet(editAreas((list) => list.map((a) => (a.id === id ? { ...a, color } : a))));
  const removeArea = (id: string) => quiet(editAreas((list) => list.filter((a) => a.id !== id)));
  const addArea = () => {
    const n = (newArea ?? '').trim();
    if (!n) return;
    setNewArea(null);
    quiet(editAreas((list) => (list.some((a) => a.name.toLowerCase() === n.toLowerCase()) ? null : [...list, { name: n, color: nextColour(list.map((a) => a.color)) }])));
  };

  const addMilestone = () => {
    const n = (newMilestone ?? '').trim();
    if (!n) return;
    setNewMilestone(null);
    createMilestone.mutate({ slug, body: { name: n } });
  };

  const handleKey = (e: KeyboardEvent, id: string) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      move(id, null, e.key === 'ArrowUp' ? -1 : 1);
    }
  };
  const drop = (e: DragEvent, id: string) => {
    e.preventDefault();
    const from = dragFrom.current;
    dragFrom.current = null;
    setOver(null);
    if (from !== null && from !== id) move(from, id);
  };

  /** One Repository value: GitHub owner/repo or URL, or any other repository address. */
  const repoShown = p.github ?? p.repo ?? '';
  const saveRepo = (v: string | null) => {
    const r = repoFields(v ?? '');
    if (r.github) return saveAsync(p.github === null && p.repo ? { github: r.github, repo: null } : { github: r.github });
    if (r.repo) return saveAsync({ repo: r.repo, github: null });
    return saveAsync({ github: null, repo: null });
  };

  return (
    <Page
      label="Project settings"
      padded
      title={
        <>
          <Link className="ps-crumb" href={archived ? paths.archivedProject(slug) : paths.project(slug)} dir="auto">
            {p.name}
          </Link>
          <span className="ps-crumb__sep" aria-hidden="true">
            <Icon name="chevron" size={14} />
          </span>
          <span>Settings</span>
        </>
      }
    >
      <div className="ps-cols">
        <div className="ps-col">
          <SetPanel title="General" disabled={archived}>
            <div className="ps-grid">
              <SettingRow label="Name">
                <TextSetting label="Name" value={p.name} nullable={false} onSave={(v) => (v ? saveAsync({ name: v }) : Promise.reject(new Error('empty name')))} />
              </SettingRow>
              <SettingRow label="Repository">
                <TextSetting label="Repository" value={repoShown} placeholder="owner/repo or URL" onSave={saveRepo} />
              </SettingRow>
              <SettingRow label="New task priority">
                <Segmented label="Priority" options={PRIORITY} value={p.defaultPriority} onChange={(defaultPriority) => save({ defaultPriority })} />
              </SettingRow>
              <SettingRow label="New task done by">
                <Segmented label="Done by" options={EXECUTOR} value={p.defaultExecutor} onChange={(defaultExecutor) => save({ defaultExecutor })} />
              </SettingRow>
            </div>
          </SetPanel>

          <SetPanel title="Milestones" className="ps-panel--list" disabled={archived}>
            <div className="ps-ms">
              {milestones.length > 0 && (
                <div className="ps-ms__head" aria-hidden="true">
                  <span />
                  <span>Name</span>
                  <span>Start</span>
                  <span>Due</span>
                </div>
              )}
              {milestones.map((m) => (
                <MilestoneRow key={m.id} m={m} onSave={(patch) => updateMilestone.mutateAsync({ id: m.id, patch })} />
              ))}
              {newMilestone === null ? (
                <button type="button" className="ps-addrow" onClick={() => setNewMilestone('')}>
                  <Icon name="plus" size={14} />
                  Add milestone
                </button>
              ) : (
                <div className="ps-addfield">
                  <Field label="New milestone" value={newMilestone} onChange={setNewMilestone} onEnter={addMilestone} placeholder="New milestone" submitHint="Add" autoFocus />
                </div>
              )}
            </div>
          </SetPanel>
        </div>

        <div className="ps-col">
          <SetPanel title="Areas" className="ps-panel--list" disabled={archived}>
            <div className="ps-areas">
              {p.areas.map((a, i) => (
                <div
                  className={`ps-area${over === a.id ? ' is-over' : ''}`}
                  key={a.id}
                  onDragOver={(e) => {
                    if (dragFrom.current === null) return;
                    e.preventDefault();
                    setOver(a.id);
                  }}
                  onDragLeave={() => setOver((o) => (o === a.id ? null : o))}
                  onDrop={(e) => drop(e, a.id)}
                >
                  <button
                    type="button"
                    className="ps-area__handle"
                    draggable
                    aria-label={`Reorder ${a.name}`}
                    title="Drag, or use the arrow keys"
                    onKeyDown={(e) => handleKey(e, a.id)}
                    onDragStart={(e) => {
                      dragFrom.current = a.id;
                      e.dataTransfer.effectAllowed = 'move';
                      const row = e.currentTarget.parentElement;
                      if (row) e.dataTransfer.setDragImage(row, 0, 0);
                    }}
                    onDragEnd={() => {
                      dragFrom.current = null;
                      setOver(null);
                    }}
                  >
                    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                      <circle cx="9" cy="6" r="1.6" />
                      <circle cx="15" cy="6" r="1.6" />
                      <circle cx="9" cy="12" r="1.6" />
                      <circle cx="15" cy="12" r="1.6" />
                      <circle cx="9" cy="18" r="1.6" />
                      <circle cx="15" cy="18" r="1.6" />
                    </svg>
                  </button>
                  <ColourButton label={`Colour of ${a.name}`} caption="Area colour" value={a.color ?? areaFallback(i)} onChange={(hex) => recolour(a.id, hex)} />
                  <InlineName label={`Area ${a.name}`} value={a.name} onSave={(v) => rename(a.id, v)} />
                  <span className="ps-item__count num">{a.tasks === 1 ? '1 task' : `${a.tasks} tasks`}</span>
                  <Button
                    variant="icon"
                    icon="close"
                    className="ps-area__delete"
                    label={`Delete ${a.name}`}
                    disabled={a.tasks > 0}
                    title={a.tasks > 0 ? 'Move its tasks to another area first' : undefined}
                    onClick={() => removeArea(a.id)}
                  />
                </div>
              ))}
              {newArea === null ? (
                <button type="button" className="ps-addrow" onClick={() => setNewArea('')}>
                  <Icon name="plus" size={14} />
                  Add area
                </button>
              ) : (
                <div className="ps-addfield">
                  <Field label="New area" value={newArea} onChange={setNewArea} onEnter={addArea} placeholder="New area" submitHint="Add" autoFocus />
                </div>
              )}
            </div>
          </SetPanel>

          <DangerZone project={p} archived={archived} />
        </div>
      </div>
    </Page>
  );
}

