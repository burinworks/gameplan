import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation } from 'wouter';
import { useDeleteProject } from '../api/hooks';
import { paths } from '../app/routes';
import { Button, Field, Sheet } from '../ui';
import './delete-project.css';

/**
 * Guarded delete: "Delete project" stays disabled until the field equals the project name exactly (case-sensitive).
 * Goes Home once the engine confirms.
 */
export function DeleteProject({ project, onClose }: { project: { slug: string; name: string }; onClose: () => void }) {
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  const del = useDeleteProject();
  const [typed, setTyped] = useState('');
  const matches = typed === project.name;

  const go = () => {
    if (!matches || del.isPending) return;
    del.mutate(
      { slug: project.slug, confirm: typed },
      {
        onSuccess: () => {
          onClose();
          navigate(paths.home);
          void qc.invalidateQueries();
        },
      },
    );
  };

  return (
    <Sheet
      title={`Delete ${project.name}?`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" label="Cancel" onClick={onClose} />
          <Button variant="primary" className="dp__delete" label="Delete project" disabled={!matches || del.isPending} onClick={go} />
        </>
      }
    >
      <div className="dp">
        <p className="dp__line">This deletes the project, its milestones, tasks and history for good. Backups keep a copy for up to 30 days.</p>
        <label className="dp__field">
          <span className="dp__label">Type the project name to confirm</span>
          <Field label="Type the project name to confirm" value={typed} onChange={setTyped} placeholder={project.name} onEnter={go} />
        </label>
      </div>
    </Sheet>
  );
}
