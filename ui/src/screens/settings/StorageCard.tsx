import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiError } from '../../api/client';
import { useStorage } from '../../api/hooks';
import { isSyncedFolder } from '../../lib/syncedFolder';
import { isTauri, native } from '../../shell/native';
import { Button, Sheet } from '../../ui';
import { fmtBytes } from './dataCopy';

function SyncedSheet({ dir, onMove, onClose }: { dir: string; onMove: () => void; onClose: () => void }) {
  return (
    <Sheet
      title="Move into a synced folder?"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" label="Cancel" onClick={onClose} />
          <Button variant="primary" label="Move anyway" onClick={onMove} />
        </>
      }
    >
      <div className="gp-set__stack">
        <p className="gp-set__sheet-text" dir="auto">
          {dir}
        </p>
        <p className="gp-set__note">iCloud, Dropbox, Google Drive and OneDrive can copy a database while Gameplan is writing to it and damage it. Backups are safe there; the live database is not.</p>
      </div>
    </Sheet>
  );
}

export function StorageCard() {
  const st = useStorage();
  const [confirm, setConfirm] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const move = useMutation({
    mutationFn: (dir: string) => api<{ restart: boolean; dbPath: string }>('POST', '/api/storage/move', { dir }),
    onSuccess: async () => {
      setDone(true);
      await native.restartEngine();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Could not move the database'),
  });
  const start = async () => {
    setError('');
    const dir = await native.pickFolder();
    if (!dir) return;
    if (isSyncedFolder(dir)) setConfirm(dir);
    else move.mutate(dir);
  };
  const d = st.data;
  const total = d ? d.dbBytes + d.backupBytes : 0;
  const dbShare = total ? Math.max(2, Math.round((d!.dbBytes / total) * 100)) : 0;
  return (
    <section className="gp-set-panel gp-set-storage" aria-label="Storage">
      <div className="gp-set-storage__head">
        <span className="gp-set-storage__total">
          <b className="num">{d ? fmtBytes(total) : ''}</b>
          <span>on this Mac</span>
        </span>
        <span className="gp-set-storage__actions">
          <button type="button" className="gp-set__btn" disabled={!d} onClick={() => d && void native.reveal(d.dbPath)}>
            Show in Finder
          </button>
          <button type="button" className="gp-set__btn" disabled={move.isPending || done} onClick={() => void start()}>
            Move…
          </button>
        </span>
      </div>
      <div className="gp-set-storage__bar" aria-hidden="true">
        <span style={{ width: `${dbShare}%` }} />
        <span />
      </div>
      {d && (
        <div className="gp-set-storage__legend">
          <span>
            <i className="is-db" />
            Database {fmtBytes(d.dbBytes)}
          </span>
          <span>
            <i className="is-backups" />
            Backups {fmtBytes(d.backupBytes)}
          </span>
        </div>
      )}
      {d && (
        <code className="gp-set-path gp-set-storage__path" title={d.dbPath} dir="auto">
          {d.dbPath}
        </code>
      )}
      {done && <p className="gp-set__note">{isTauri() ? 'Moved. Gameplan is restarting…' : 'Moved. Restart Gameplan to use the new location.'}</p>}
      {error && (
        <p className="gp-set-row__error" role="alert">
          {error}
        </p>
      )}
      {confirm && (
        <SyncedSheet
          dir={confirm}
          onClose={() => setConfirm(null)}
          onMove={() => {
            const dir = confirm;
            setConfirm(null);
            move.mutate(dir);
          }}
        />
      )}
    </section>
  );
}
