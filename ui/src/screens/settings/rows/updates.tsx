import { native } from '../../../shell/native';
import { updateLine, useBuildInfo, useUpdateState } from '../../../shell/build';
import { Button, Toggle } from '../../../ui';
import type { RowDef } from './types';

const useNoUpdates = () => !useBuildInfo().updates;

function UpdateLine() {
  return <>{updateLine(useBuildInfo(), useUpdateState())}</>;
}

function UpdateButton() {
  const b = useBuildInfo();
  const u = useUpdateState();
  if (u.state === 'ready') return <Button variant="primary" label={`Restart ${b.name}`} onClick={() => void native.restartToUpdate()} />;
  if (u.state === 'available') return <Button variant="primary" label={`Install ${u.version}`} onClick={() => void native.checkForUpdates(true)} />;
  const busy = u.state === 'checking' || u.state === 'installing';
  return <Button variant="secondary" label="Check for Updates…" disabled={busy || !b.updates} onClick={() => void native.checkForUpdates(false)} />;
}

export const updatesRows: RowDef[] = [
  {
    id: 'auto_install_updates',
    page: 'general',
    part: 'Updates',
    label: 'Automatically install updates',
    keywords: ['update', 'upgrade', 'new version'],
    icon: 'download',
    tile: '#2E9E58',
    useDisabled: useNoUpdates,
    render: ({ s, set }) => <Toggle label="Automatically install updates" checked={s.auto_install_updates} onChange={(v) => set('auto_install_updates', v)} />,
  },
  {
    id: 'beta_updates',
    page: 'general',
    part: 'Updates',
    label: 'Join the beta program',
    keywords: ['beta', 'early', 'preview', 'update'],
    icon: 'sparkle',
    tile: '#B66AD0',
    sub: () => 'Get new features early. Leaving keeps you on the beta until a newer stable version ships.',
    useDisabled: useNoUpdates,
    render: ({ s, save }) => (
      <Toggle label="Join the beta program" checked={s.beta_updates} onChange={(v) => void save({ beta_updates: v }, () => void native.checkForUpdates(false))} />
    ),
  },
  {
    id: 'update_check',
    page: 'general',
    part: 'Updates',
    label: 'Software update',
    keywords: ['version', 'check for updates', 'update', 'upgrade'],
    icon: 'refresh',
    tile: '#2F6BF0',
    sub: () => <UpdateLine />,
    useDisabled: useNoUpdates,
    render: () => <UpdateButton />,
  },
];
