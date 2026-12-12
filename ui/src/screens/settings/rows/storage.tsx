import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../api/client';
import { useStorage, type VerifyResult } from '../../../api/hooks';
import { native } from '../../../shell/native';
import { fmtBytes } from '../dataCopy';
import type { RowDef } from './types';

export const RESTORE_EVENT = 'gp:settings-restore';

function verifiedWhen(iso: string, now: Date): string {
  const d = new Date(iso);
  const same = d.toDateString() === now.toDateString();
  return same ? 'today' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function SizeControl() {
  const qc = useQueryClient();
  const st = useStorage();
  const run = useMutation({
    mutationFn: () => api<{ before: number; after: number }>('POST', '/api/storage/optimize'),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['storage'] }),
  });
  return (
    <>
      <span className="gp-set-value num">{st.data ? fmtBytes(st.data.dbBytes) : ''}</span>
      <button type="button" className="gp-set__btn" disabled={run.isPending} onClick={() => run.mutate()}>
        {run.isPending ? 'Optimizing…' : 'Optimize'}
      </button>
    </>
  );
}

function VerifyControl() {
  const qc = useQueryClient();
  const st = useStorage();
  const run = useMutation({
    mutationFn: () => api<VerifyResult>('POST', '/api/storage/verify'),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['storage'] }),
  });
  const last = run.data ?? st.data?.lastVerify ?? null;
  return (
    <>
      {last && last.ok && <span className="gp-set-value">OK · {verifiedWhen(last.at, new Date())}</span>}
      {last && !last.ok && (
        <>
          <span className="gp-set-row__error" dir="auto">
            {last.first}
          </span>
          <button type="button" className="gp-set__btn" onClick={() => window.dispatchEvent(new Event(RESTORE_EVENT))}>
            Restore from backup…
          </button>
        </>
      )}
      <button type="button" className="gp-set__btn" disabled={run.isPending} onClick={() => run.mutate()}>
        {run.isPending ? 'Verifying…' : 'Verify'}
      </button>
    </>
  );
}

function useVerifyTone(): 'bad' | undefined {
  const st = useStorage();
  return st.data?.lastVerify && !st.data.lastVerify.ok ? 'bad' : undefined;
}

export const storageRows: RowDef[] = [
  {
    id: 'db_size',
    page: 'data',
    part: 'Storage',
    label: 'Database size',
    keywords: ['vacuum', 'optimize', 'compact', 'size'],
    icon: 'database',
    tile: '#5B5BD6',
    render: () => <SizeControl />,
  },
  {
    id: 'db_verify',
    page: 'data',
    part: 'Storage',
    label: 'Verify database',
    keywords: ['integrity', 'check', 'corrupt', 'repair'],
    icon: 'shield',
    tile: '#2E9E58',
    useTone: useVerifyTone,
    render: () => <VerifyControl />,
  },
];

export async function pickBackupDir(save: (b: { backup_dir: string }) => Promise<boolean>): Promise<void> {
  const dir = await native.pickFolder();
  if (dir) await save({ backup_dir: dir });
}
