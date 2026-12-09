import { useQueryClient } from '@tanstack/react-query';
import { useBackupNow, useBackups, type BackupItem } from '../../../api/hooks';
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
    <section className="gp-set-panel gp-set-recent" aria-label="Recent backups">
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

export function DataPage() {
  return (
    <div className="gp-set-cols">
      <div className="gp-set-col" />
      <div className="gp-set-col">
        <RowPanel title="Backups">
          <SettingRow id="backup_every" />
          <SettingRow id="backup_keep" />
          <SettingRow id="backup_dir" />
        </RowPanel>
        <RecentBackups onRestore={() => {}} />
      </div>
    </div>
  );
}
