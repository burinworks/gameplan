import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useMemo, useState, type ReactNode, type Ref } from 'react';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { setTransport } from '../../../api/client';
import { AppLayout } from '../../../app/App';
import { AppActionsContext } from '../../../app/appActions';
import { ShortcutsOff } from '../../../app/shortcuts';
import { PortalHost } from '../../../ui/portal';
import type { Story } from './storyApi';

let current: Story | null = null;

export interface StoryNav {
  navigate(path: string): void;
}

export interface StoryWindowProps {
  story: Story;
  path: string;
  active: boolean;
  rootRef?: Ref<HTMLDivElement>;
  navRef?: { current: StoryNav | null };
  overlay?: ReactNode;
}

export function StoryWindow({ story, path, active, rootRef, navRef, overlay }: StoryWindowProps) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [newProject, setNewProject] = useState(false);
  const loc = useMemo(() => memoryLocation({ path }), [story]);
  const qc = useMemo(() => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: false, refetchOnWindowFocus: false } } }), [story]);
  const actions = useMemo(() => ({ openNewProject: () => setNewProject(true), openSearch: () => {} }), []);

  useLayoutEffect(() => {
    if (!active || current === story) return;
    current = story;
    setTransport(story.transport);
  }, [active, story]);
  if (navRef) navRef.current = { navigate: (to) => loc.navigate(to, { replace: true }) };

  useEffect(() => {
    const off = story.onChange(() => void qc.invalidateQueries());
    return () => {
      off();
      if (current === story) {
        current = null;
        setTransport(null);
      }
    };
  }, [story, qc]);

  return (
    <QueryClientProvider client={qc}>
      <Router hook={loc.hook} searchHook={loc.searchHook}>
        <ShortcutsOff.Provider value>
          <AppActionsContext.Provider value={actions}>
            <div className="intro-story" ref={rootRef} inert>
              <div className="intro-stage" ref={setHost}>
                <PortalHost.Provider value={host}>
                  <div className="gp-window intro-win">
                    <span className="intro-lights" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                    <AppLayout newProject={newProject} onNewProject={setNewProject} />
                  </div>
                </PortalHost.Provider>
              </div>
              {overlay}
            </div>
          </AppActionsContext.Provider>
        </ShortcutsOff.Provider>
      </Router>
    </QueryClientProvider>
  );
}
