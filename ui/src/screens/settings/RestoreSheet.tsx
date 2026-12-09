import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiError } from '../../api/client';
import type { BackupItem } from '../../api/hooks';
import { Button, Sheet } from '../../ui';
import { countsLine } from './dataCopy';
import { backupLabel } from './pages/DataPage';

type Counts = { projects: number; tasks: number };

export function RestoreSheet({ backup, onClose }: { backup: BackupItem; onClose: () => void }) {
  const qc = useQueryClient();
  const path = `/api/backups/${encodeURIComponent(backup.file)}`;
  const summary = useQuery({ queryKey: ['backupSummary', backup.file], queryFn: () => api<Counts>('GET', `${path}/summary`) });
  const [error, setError] = useState('');
  const restore = useMutation({
    mutationFn: () => api<Counts>('POST', `${path}/restore`),
    onSuccess: () => {
      void qc.invalidateQueries();
      onClose();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Could not restore'),
  });
  return (
    <Sheet
      title="Restore this backup?"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" label="Cancel" onClick={onClose} />
          <Button variant="primary" label="Restore" disabled={!summary.data || restore.isPending} onClick={() => restore.mutate()} />
        </>
      }
    >
      <div className="gp-set__stack">
        <p className="gp-set__sheet-text">
          <b className="num">{backupLabel(backup.at, new Date())}</b>
          {summary.data && <span className="gp-set-restore__counts">{countsLine(summary.data)}</span>}
        </p>
        <p className="gp-set__note">This replaces everything in Gameplan. Your current data is backed up first.</p>
        {(error || summary.error) && (
          <p className="gp-set-row__error" role="alert">
            {error || 'This backup cannot be read'}
          </p>
        )}
      </div>
    </Sheet>
  );
}
