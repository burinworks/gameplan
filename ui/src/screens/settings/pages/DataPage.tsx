import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useBackupNow, useBackups, type BackupItem } from '../../../api/hooks';
import { Menu } from '../../../ui';
import { ImportSheet, readImportFile, type ImportFile } from '../ImportSheet';
import { RestoreSheet } from '../RestoreSheet';
import { StorageCard } from '../StorageCard';
import { RESTORE_EVENT } from '../rows/storage';
import { SettingsGlyph } from '../icons';
import { RowPanel, SettingRow } from '../rows';

const RECENT = 4;

export function backupLabel(iso: string, now: Date): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff === 0) return `Today ${time}`;
  if (diff === 1) return `Yesterday ${time}`;
  return `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${time}`;
}

export function RecentBackups({ onRestore }: { onRestore: (b: BackupItem) => void }) {
  const qc = useQueryClient();
  const backups = useBackups();
  const now = useBackupNow();
  const items = backups.data?.items.slice(0, RECENT) ?? [];
  const today = new Date();
  return (
    <section className="gp-set-panel gp-set-recent" aria-label="Recent backups" id="gp-set-recent" tabIndex={-1}>
      <div className="gp-set-recent__head">
        <b>Recent backups</b>
        <button
          type="button"
          className="gp-set__btn"
          disabled={now.isPending}
          onClick={() => now.mutate(undefined, { onSuccess: () => void qc.invalidateQueries({ queryKey: ['backups'] }) })}
        >
          Back up now
        </button>
      </div>
      {backups.data && items.length === 0 && <p className="gp-set-empty">No backups yet</p>}
      {items.map((b) => (
        <div key={b.file} className="gp-set-row gp-set-recent__row">
          <span className="gp-set-recent__label">
            <SettingsGlyph name="history" size={14} />
            <span className="num">{backupLabel(b.at, today)}</span>
          </span>
          <button type="button" className="gp-set__btn" onClick={() => onRestore(b)}>
            Restore
          </button>
        </div>
      ))}
    </section>
  );
}

function download(href: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = '';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function ImportExport() {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<ImportFile | null>(null);
  const [error, setError] = useState('');
  const pick = async (f: File | undefined) => {
    if (!f) return;
    const parsed = readImportFile(await f.text());
    if (input.current) input.current.value = '';
    if (!parsed) return setError('This is not a Gameplan export');
    setError('');
    setFile({ name: f.name, ...parsed });
  };
  return (
    <section className="gp-set-group" aria-label="Import & Export">
      <h3 className="gp-set-group__title">Import &amp; Export</h3>
      <div className="gp-set-tiles">
        <Menu
          trigger="Export data…"
          label="Export data…"
          align="start"
          triggerClassName="gp-set-tilebtn"
          items={[
            { label: 'JSON', onSelect: () => download('/api/export?format=json') },
            { label: 'Markdown', onSelect: () => download('/api/export?format=md') },
            { label: 'CSV', onSelect: () => download('/api/export?format=csv') },
          ]}
        />
        <button type="button" className="gp-set-tilebtn" onClick={() => input.current?.click()}>
          Import data…
        </button>
        <input ref={input} type="file" accept=".json,application/json" aria-label="Import data file" hidden onChange={(e) => void pick(e.target.files?.[0])} />
      </div>
      {error && (
        <p className="gp-set-row__error" role="alert">
          {error}
        </p>
      )}
      {file && <ImportSheet file={file} onClose={() => setFile(null)} />}
    </section>
  );
}

export function DataPage() {
  const [restoring, setRestoring] = useState<BackupItem | null>(null);
  useEffect(() => {
    const go = () => {
      const el = document.getElementById('gp-set-recent');
      el?.scrollIntoView?.({ block: 'nearest' });
      el?.focus();
    };
    window.addEventListener(RESTORE_EVENT, go);
    return () => window.removeEventListener(RESTORE_EVENT, go);
  }, []);
  return (
    <div className="gp-set-cols">
      <div className="gp-set-col">
        <StorageCard />
        <RowPanel>
          <SettingRow id="db_size" />
          <SettingRow id="db_verify" />
        </RowPanel>
        <ImportExport />
        <RowPanel title="Cleanup">
          <SettingRow id="archive_purge_days" />
          <SettingRow id="activity_keep_days" />
        </RowPanel>
        <RowPanel>
          <SettingRow id="erase" />
        </RowPanel>
      </div>
      <div className="gp-set-col">
        <RowPanel title="Backups">
          <SettingRow id="backup_every" />
          <SettingRow id="backup_keep" />
          <SettingRow id="backup_dir" />
        </RowPanel>
        <RecentBackups onRestore={setRestoring} />
        {restoring && <RestoreSheet backup={restoring} onClose={() => setRestoring(null)} />}
      </div>
    </div>
  );
}
