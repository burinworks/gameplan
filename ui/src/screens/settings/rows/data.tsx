import { Segmented } from '../../../ui';
import { pickBackupDir } from './storage';
import type { RowDef } from './types';

export const dataRows: RowDef[] = [
  {
    id: 'backup_every',
    page: 'data',
    part: 'Backups',
    label: 'Automatic backups',
    keywords: ['backup', 'snapshot', 'schedule', 'hourly', 'daily', 'weekly'],
    icon: 'history',
    tile: '#2E9E58',
    render: (c) => (
      <Segmented
        label="Automatic backups"
        value={c.s.backup_every as 'hourly' | 'daily' | 'weekly' | 'off'}
        options={[
          { value: 'hourly', label: 'Hourly' },
          { value: 'daily', label: 'Daily' },
          { value: 'weekly', label: 'Weekly' },
          { value: 'off', label: 'Off' },
        ]}
        onChange={(v) => c.set('backup_every', v)}
      />
    ),
  },
  {
    id: 'backup_keep',
    page: 'data',
    part: 'Backups',
    label: 'Backups to keep',
    keywords: ['backup', 'retention', 'keep'],
    icon: 'stack',
    tile: '#1E96AC',
    render: (c) => (
      <Segmented
        label="Backups to keep"
        value={String(c.s.backup_keep) as '10' | '30' | '100'}
        options={[
          { value: '10', label: '10' },
          { value: '30', label: '30' },
          { value: '100', label: '100' },
        ]}
        onChange={(v) => c.set('backup_keep', Number(v))}
      />
    ),
  },
  {
    id: 'backup_dir',
    page: 'data',
    part: 'Backups',
    label: 'Backup location',
    keywords: ['backup', 'folder', 'location', 'path'],
    icon: 'folder',
    tile: '#2F6BF0',
    render: (c) => (
      <>
        <code className="gp-set-path" title={c.s.backup_dir ?? undefined} dir="auto">
          {c.s.backup_dir ?? 'Default'}
        </code>
        {c.s.backup_dir && (
          <button type="button" className="gp-set__btn" onClick={() => void c.save({ backup_dir: null })}>
            Use default
          </button>
        )}
        <button type="button" className="gp-set__btn" onClick={() => void pickBackupDir(c.save)}>
          Change…
        </button>
      </>
    ),
  },
];
