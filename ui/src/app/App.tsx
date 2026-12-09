import { useEffect, useMemo, useRef, useState } from 'react';
import { Redirect, Route, Switch, useLocation, useRoute, useSearch } from 'wouter';
import { ArchivedView, setErrorLine, useSettings } from '../api/hooks';
import { undoLast } from '../api/live';
import { Pane, useCloseTask, usePaneNav } from '../pane/Pane';
import { SettingsSheet } from '../screens/settings/SettingsSheet';
import { isSettingsPage, openSettings } from '../screens/settings/sheetState';
import { Home } from '../screens/home/Home';
import { Inbox } from '../screens/inbox/Inbox';
import { Archived } from '../screens/archive/Archived';
import { focusTopSearch, SearchScreen } from '../screens/search/SearchScreen';
import { ProjectScreen } from '../screens/project/ProjectScreen';
import { ProjectSettings } from '../screens/project/ProjectSettings';
import { openTopSearch, SearchControl } from '../search/QuickSearch';
import { NewProject } from '../sheets/NewProject';
import { EngineDown } from '../shell/EngineDown';
import { onNavigate } from '../shell/native';
import { Sidebar } from '../shell/Sidebar';
import { TopBar } from '../shell/TopBar';
import { applyTheme } from '../theme';
import { Toaster } from '../ui/Toaster';
import '../ui/primitives.css';
import './app.css';
import { AppActionsContext } from './appActions';
import { useArchivedFlag } from './archived';
import { isTab, parsePane, parseSearchUrl, paths, type ProjectTab } from './routes';
import { useShortcut } from './shortcuts';
import { skipNextExit } from '../ui/motion';

function SettingsLink({ page, back }: { page?: string; back: string }) {
  const [, navigate] = useLocation();
  useEffect(() => {
    openSettings(isSettingsPage(page) ? page : undefined);
    navigate(back, { replace: true });
  }, [page, back, navigate]);
  return null;
}

function ProjectRoute({ slug, tab }: { slug: string; tab?: string }) {
  return <ProjectScreen slug={slug} tab={isTab(tab) ? tab : 'timeline'} />;
}

export function App() {
  const settings = useSettings();
  const [newProject, setNewProject] = useState(false);
  const [loc, navigate] = useLocation();
  const search = useSearch();
  const [onProject, params] = useRoute('/p/:slug/*?');
  const slug = onProject ? params.slug : undefined;
  const [onSearchPage] = useRoute('/search');
  const searchPaneSlug = onSearchPage ? parseSearchUrl(search).taskIn : undefined;
  const paneSlug = slug ?? searchPaneSlug;
  const paneOpen = !!paneSlug && parsePane(search) !== null;
  const archivedView = useArchivedFlag(slug);
  const closePane = useCloseTask();
  const { openNewTask } = usePaneNav();
  const lastScreen = useRef(paths.home);
  const onSettingsRoute = loc === '/settings' || loc.startsWith('/settings/');
  useEffect(() => {
    if (!onSettingsRoute) lastScreen.current = loc + (search ? `?${search}` : '');
  }, [loc, search, onSettingsRoute]);

  const actions = useMemo(() => ({ openNewProject: () => setNewProject(true), openSearch: openTopSearch }), []);

  const s = settings.data;
  useEffect(() => {
    applyTheme({ appearance: (s?.appearance as 'system' | 'light' | 'dark' | undefined) ?? 'system', accent: s?.accent ?? '#2F6BF0' });
  }, [s?.appearance, s?.accent]);

  useEffect(() => onNavigate((path) => navigate(path)), [navigate]);

  useShortcut('mod+k', openTopSearch);
  useShortcut('/', openTopSearch);
  useShortcut('mod+,', () => openSettings());
  useShortcut('mod+shift+n', () => setNewProject(true));
  useShortcut('mod+n', () => slug && openNewTask(slug), { when: () => !!slug && !archivedView });
  const tabKey = (tab: ProjectTab) => () => slug && navigate(paths.project(slug, tab));
  const onTabs = { when: () => !!slug && !loc.endsWith('/settings') };
  useShortcut('mod+1', tabKey('timeline'), onTabs);
  useShortcut('mod+2', tabKey('list'), onTabs);
  useShortcut('mod+3', tabKey('updates'), onTabs);
  useShortcut('mod+z', () => {
    undoLast().catch((e: unknown) => setErrorLine(e instanceof Error ? e.message : 'Could not undo'));
  });
  useShortcut('escape', () => {
    if (newProject) setNewProject(false);
    else if (paneOpen) {
      skipNextExit();
      closePane();
    }
    else if (onSearchPage) focusTopSearch();
  });

  return (
    <AppActionsContext.Provider value={actions}>
    <div className="gp-window">
      <EngineDown />
      <Toaster />
      <div className="gp-app">
        <Sidebar onNewProject={() => setNewProject(true)} />
        <div className="gp-content">
        <TopBar search={<SearchControl />} />
        <div className="gp-card">
          <main className="gp-main">
            <ArchivedView.Provider value={archivedView}>
            <Switch>
              <Route path={paths.home}>
                <Home />
              </Route>
              <Route path={paths.inbox}>
                <Inbox />
              </Route>
              <Route path={paths.archive}>
                <Archived />
              </Route>
              <Route path="/search">
                <SearchScreen />
              </Route>
              <Route path="/settings/:page?">{(p) => <SettingsLink page={p.page} back={lastScreen.current} />}</Route>
              <Route path="/p/:slug/settings">{(p) => <ProjectSettings slug={p.slug} />}</Route>
              <Route path="/p/:slug/:tab?">{(p) => <ProjectRoute slug={p.slug} tab={p.tab} />}</Route>
              <Route>
                <Redirect to={paths.home} />
              </Route>
            </Switch>
            </ArchivedView.Provider>
          </main>
          {slug && (
            <ArchivedView.Provider value={archivedView}>
              <Pane slug={slug} readOnly={archivedView} />
            </ArchivedView.Provider>
          )}
          {!slug && searchPaneSlug && <Pane slug={searchPaneSlug} outsideProject />}
        </div>
        </div>
      </div>
      <SettingsSheet />
      {newProject && <NewProject onClose={() => setNewProject(false)} />}
    </div>
    </AppActionsContext.Provider>
  );
}
