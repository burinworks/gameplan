import { asWeekStart } from '../../../src/clock';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import { useCreateMilestone, useSettings } from '../api/hooks';
import type { ProjectTree } from '../api/types';
import { today } from '../app/today';
import { nextColour } from '../sheets/NewProject';
import { Button, DateField, Segmented } from '../ui';
import { ColourPicker } from '../ui/ColourPicker';
import { START_AFTER_DUE } from './NewMilestone';
import { addDays } from './dates';
import './milestone-popover.css';
import { MOTION, useDeferredClose } from '../ui/motion';
import { Popover } from '../ui/Popover';

export function suggestedDue(tree: ProjectTree | undefined): string {
  const tomorrow = addDays(today(), 1);
  const last = (tree?.milestones ?? [])
    .map((m) => m.due)
    .filter((d): d is string => !!d)
    .sort()
    .pop();
  const d = addDays(last ?? today(), 14);
  return d < tomorrow ? tomorrow : d;
}

export interface MilestonePopoverProps {
  slug: string;
  tree: ProjectTree | undefined;
  anchor: HTMLElement;
  onClose: () => void;
  onCreated: (id: string) => void;
}

export function MilestonePopover({ slug, tree, anchor, onClose, onCreated }: MilestonePopoverProps) {
  const create = useCreateMilestone();
  const qc = useQueryClient();
  const settings = useSettings();
  const weekStart = asWeekStart(settings.data?.week_start);
  const busy = useRef(false);
  const anchorRef = useMemo(() => ({ current: anchor }), [anchor]);
  const [open, setOpen] = useState(true);
  const leave = useDeferredClose(onClose, MOTION.d1);
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [start, setStart] = useState('');
  const [colour, setColour] = useState<string | null>(null);
  const [status, setStatus] = useState<'planned' | 'active'>('planned');
  const [error, setError] = useState('');

  const due = picked ?? suggestedDue(tree);
  const defaultColour = useMemo(() => nextColour((tree?.milestones ?? []).map((m) => m.color)), [tree]);
  const chosen = colour ?? defaultColour;

  const esc = useRef(false);
  const shut = () => {
    setOpen(false);
    if (esc.current) onClose();
    else leave.close();
  };

  const badStart = !!start && start > due;
  const valid = name.trim() !== '' && !badStart;
  const submit = () => {
    if (!valid || busy.current) return;
    busy.current = true;
    setError('');
    create.mutate(
      { slug, body: { name: name.trim(), ...(start ? { start } : {}), due, color: chosen, status } },
      {
        onSettled: () => void (busy.current = false),
        onSuccess: (m) => {
          void qc.invalidateQueries({ queryKey: ['project', slug] });
          onCreated(m.id);
        },
        onError: (e) => setError(e instanceof Error && e.message ? e.message : 'Could not create the milestone'),
      },
    );
  };
  const cancel = () => {
    shut();
    anchor.focus();
  };

  return (
    <Popover
      open={open}
      onClose={shut}
      anchor={anchorRef}
      label="New milestone"
      role="dialog"
      gap={6}
      matchWidth
      ownsAnchor={false}
      className="gp-mp"
      onKeyDown={(e) => {
        esc.current = e.key === 'Escape';
        if (e.key === 'Enter' && !e.nativeEvent.isComposing && !(e.target instanceof HTMLButtonElement)) {
          e.preventDefault();
          e.stopPropagation();
          submit();
        }
      }}
    >
      <label className="gp-mp__row">
        <span className="gp-mp__key">Name</span>
        <input className="gp-pane__input" dir="auto" aria-label="Milestone name" placeholder="e.g. Beta release" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="gp-mp__row">
        <span className="gp-mp__key">Start</span>
        <DateField label="Milestone start" value={start} onChange={setStart} weekStart={weekStart} />
      </div>
      {badStart && (
        <p className="gp-mp__error" role="alert">
          {START_AFTER_DUE}
        </p>
      )}
      <div className="gp-mp__row">
        <span className="gp-mp__key">Due</span>
        <DateField label="Milestone due" value={due} onChange={setPicked} required min={addDays(today(), 1)} weekStart={weekStart} />
      </div>
      <div className="gp-mp__row">
        <span className="gp-mp__key">Colour</span>
        <ColourPicker value={chosen} onChange={setColour} label="Milestone colour" caption="Milestone colour" />
      </div>
      <div className="gp-mp__row">
        <span className="gp-mp__key">Status</span>
        <Segmented
          label="Status"
          options={[
            { value: 'planned', label: 'Planned' },
            { value: 'active', label: 'Active' },
          ]}
          value={status}
          onChange={setStatus}
        />
      </div>
      {error && (
        <p className="gp-mp__error" role="alert">
          {error}
        </p>
      )}
      <div className="gp-mp__foot">
        <Button variant="secondary" label="Cancel" onClick={() => cancel()} />
        <Button variant="primary" label="Create milestone" onClick={submit} disabled={!valid} />
      </div>
    </Popover>
  );
}
