import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useInfo } from '../api/hooks';
import { native, onShellEvent, UPDATE_EVENT, type BuildInfo, type UpdateState } from './native';

export const REPO_URL = 'https://github.com/burinworks/gameplan';

export function browserBuild(version: string | null | undefined): BuildInfo {
  const v = version ?? '';
  return { name: 'Gameplan', channel: 'local', version: v, build: null, commit: null, pullRequest: null, tag: null, badge: null, fullVersion: v, updates: false };
}

export function useBuildInfo(): BuildInfo {
  const shell = useQuery({ queryKey: ['build-info'], queryFn: () => native.buildInfo(), staleTime: Infinity });
  const info = useInfo();
  return shell.data ?? browserBuild(info.data?.version);
}

export function useUpdateState(): UpdateState {
  const [state, setState] = useState<UpdateState>({ state: 'idle' });
  useEffect(() => {
    let live = true;
    void native.updateState().then((s) => live && setState(s));
    const stop = onShellEvent<UpdateState>(UPDATE_EVENT, setState);
    return () => {
      live = false;
      stop();
    };
  }, []);
  return state;
}

export function updateLine(b: BuildInfo, u: UpdateState): string {
  const version = `Version ${b.fullVersion}`;
  switch (u.state) {
    case 'off':
      return "This build doesn't update itself. Install a newer build to update it.";
    case 'checking':
      return `${version} · Checking…`;
    case 'upToDate':
      return `${version} · Up to date`;
    case 'available':
      return `${version} · ${u.version} is available`;
    case 'installing':
      return `${version} · Installing ${u.version}…`;
    case 'ready':
      return `${u.version} is installed. Restart ${b.name} to use it.`;
    case 'failed':
      return `${version} · Couldn't check: ${u.message}`;
    default:
      return version;
  }
}
