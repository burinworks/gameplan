import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useInfo, useMcpConnect, useRotateToken } from '../../../api/hooks';
import { Toggle } from '../../../ui';
import { Endpoint, RotateSheet } from '../AppSettings';
import { ConnectSheet } from '../ConnectSheet';
import type { RowCtx, RowDef } from './types';

function ServerControl({ save }: Pick<RowCtx, 'save'>) {
  const qc = useQueryClient();
  const info = useInfo();
  const connect = useMcpConnect();
  if (!connect.data || !info.data) return <div className="gp-set__mono" />;
  return (
    <Endpoint
      endpoint={connect.data.endpoint}
      port={info.data.port}
      configured={info.data.configuredPort ?? info.data.port}
      onSave={(port) => save({ port }, () => void qc.invalidateQueries({ queryKey: ['info'] }))}
    />
  );
}

function SetUpButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="gp-set__btn" onClick={() => setOpen(true)}>
        Set up…
      </button>
      {open && <ConnectSheet onClose={() => setOpen(false)} />}
    </>
  );
}

function RotateButton() {
  const qc = useQueryClient();
  const rotate = useRotateToken();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="gp-set__btn" onClick={() => setOpen(true)}>
        Rotate…
      </button>
      {open && (
        <RotateSheet
          busy={rotate.isPending}
          onClose={() => setOpen(false)}
          onRotate={() =>
            rotate.mutate(undefined, {
              onSuccess: (fresh) => {
                qc.setQueryData(['mcpConnect'], fresh);
                setOpen(false);
              },
            })
          }
        />
      )}
    </>
  );
}

const permission = (id: 'agents_need_review' | 'agents_require_reason' | 'agents_can_archive' | 'agents_can_create_projects', label: string, icon: RowDef['icon'], tile: string, keywords: string[]): RowDef => ({
  id,
  page: 'agents',
  part: 'Permissions',
  label,
  keywords,
  icon,
  tile,
  render: (c) => <Toggle label={label} checked={c.s[id]} onChange={(v) => c.set(id, v)} />,
});

export const agentsRows: RowDef[] = [
  {
    id: 'port',
    page: 'agents',
    part: 'Server',
    label: 'MCP server',
    keywords: ['port', 'address', 'endpoint', 'url', 'running'],
    icon: 'server',
    tile: '#8E5CE6',
    render: (c) => (
      <>
        <span className="gp-set__running">
          <span className="gp-set__dot" aria-hidden="true" />
          Running
        </span>
        <ServerControl save={c.save} />
      </>
    ),
  },
  {
    id: 'connect',
    page: 'agents',
    part: 'Server',
    label: 'Connect an app',
    keywords: ['setup', 'claude code', 'codex', 'cursor', 'mcp', 'snippet'],
    icon: 'link',
    tile: '#2F6BF0',
    render: () => <SetUpButton />,
  },
  {
    id: 'mcp_token',
    page: 'agents',
    part: 'Server',
    label: 'Access token',
    keywords: ['token', 'rotate', 'secret', 'key'],
    icon: 'key',
    tile: '#D79A07',
    render: () => <RotateButton />,
  },
  permission('agents_need_review', 'Require review for AI work', 'checkCircle', '#2E9E58', ['review', 'approve']),
  permission('agents_require_reason', 'Require a reason for date changes', 'message', '#2F6BF0', ['reason', 'dates', 'reschedule']),
  permission('agents_can_archive', 'Allow archiving', 'archive', '#E8800F', ['archive', 'agents']),
  permission('agents_can_create_projects', 'Allow creating projects', 'folderPlus', '#1E96AC', ['new project', 'agents']),
];
