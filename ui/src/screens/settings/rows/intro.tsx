import { useQueryClient } from '@tanstack/react-query';
import { useAddDemo, useOnboarding } from '../../../api/hooks';
import { paths } from '../../../app/routes';
import { isTauri, native } from '../../../shell/native';
import type { RowDef } from './types';

export const introNav = { open: (): void => window.location.assign(paths.intro) };

function ShowIntro() {
  const show = () => (isTauri() ? void native.showIntro() : introNav.open());
  return (
    <button type="button" className="gp-set__btn" onClick={show}>
      Show intro
    </button>
  );
}

function AddDemo() {
  const qc = useQueryClient();
  const add = useAddDemo();
  return (
    <button type="button" className="gp-set__btn" disabled={add.isPending} onClick={() => add.mutate(undefined, { onSuccess: () => void qc.invalidateQueries() })}>
      Add demo
    </button>
  );
}

const useDemoExists = (): boolean => useOnboarding().data?.demoExists !== false;

export const introRows: RowDef[] = [
  {
    id: 'show_intro',
    page: 'general',
    part: 'Intro',
    label: 'Show intro again',
    keywords: ['onboarding', 'welcome', 'tour', 'intro'],
    icon: 'sparkle',
    tile: '#8E5CE6',
    render: () => <ShowIntro />,
  },
  {
    id: 'add_demo',
    page: 'general',
    part: 'Intro',
    label: 'Add demo project',
    keywords: ['demo', 'sample', 'example', 'podcast'],
    icon: 'folderPlus',
    tile: '#2E9E58',
    useHidden: useDemoExists,
    render: () => <AddDemo />,
  },
];
