import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiError } from '../../api/client';
import { Button, Sheet } from '../../ui';
import { countsLine } from './dataCopy';

export type ImportFile = { name: string; data: unknown; counts: { projects: number; tasks: number } };

export function readImportFile(text: string): Omit<ImportFile, 'name'> | null {
  try {
    const data = JSON.parse(text) as { schemaVersion?: unknown; tables?: Record<string, unknown[]> };
    if (typeof data?.schemaVersion !== 'number' || !data.tables || typeof data.tables !== 'object') return null;
    return { data, counts: { projects: data.tables.projects?.length ?? 0, tasks: data.tables.tasks?.length ?? 0 } };
  } catch {
    return null;
  }
}

export function ImportSheet({ file, onClose }: { file: ImportFile; onClose: () => void }) {
  const qc = useQueryClient();
  const [error, setError] = useState('');
  const run = useMutation({
    mutationFn: (mode: 'merge' | 'replace') => api('POST', `/api/import?mode=${mode}`, file.data),
    onSuccess: () => {
      void qc.invalidateQueries();
      onClose();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Could not import'),
  });
  return (
    <Sheet
      title="Import data"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" label="Cancel" onClick={onClose} />
          <Button variant="secondary" label="Replace everything" disabled={run.isPending} onClick={() => run.mutate('replace')} />
          <Button variant="primary" label="Merge" disabled={run.isPending} onClick={() => run.mutate('merge')} />
        </>
      }
    >
      <div className="gp-set__stack">
        <p className="gp-set__sheet-text">
          <b dir="auto">{file.name}</b>
          <span className="gp-set-restore__counts">{countsLine(file.counts)}</span>
        </p>
        <p className="gp-set__note">Merge keeps what you have and adds the rest. Replace everything backs up first, then swaps in this file.</p>
        {error && (
          <p className="gp-set-row__error" role="alert">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  );
}
