import { useAppIcon } from '../shell/appIcon';
import { useDockBadge } from '../shell/useDockBadge';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Redirect, Route, Switch, useLocation, useRoute, useSearch } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { ArchivedView, setErrorLine, usePatchSettings, useSettings } from '../api/hooks';
import { undoLast } from '../api/live';
import { Pane, useCloseTask, usePaneNav } from '../pane/Pane';
import { SettingsSheet } from '../screens/settings/SettingsSheet';
import { openSettings, resolveSettingsPage } from '../screens/settings/sheetState';
import { Home } from '../screens/home/Home';
import { Inbox } from '../screens/inbox/Inbox';
import { Archived } from '../screens/archive/Archived';
import { focusTopSearch, SearchScreen } from '../screens/search/SearchScreen';
import { ProjectScreen } from '../screens/project/ProjectScreen';
import { ProjectSettings } from '../screens/project/ProjectSettings';
import { openTopSearch, SearchControl } from '../search/QuickSearch';
import { NewProject } from '../sheets/NewProject';
import { EngineDown } from '../shell/EngineDown';
import { native, onNavigate } from '../shell/native';
import { Sidebar } from '../shell/Sidebar';
import { TopBar } from '../shell/TopBar';
import { applyUiZoom, canZoom, nextScale } from '../lib/uiScale';
import { applyTheme, themeFrom, windowOpacity } from '../theme';
import { Toaster } from '../ui/Toaster';
import '../ui/primitives.css';
import './app.css';
import { AppActionsContext } from './appActions';
import { useArchivedFlag } from './archived';
import { isTab, parsePane, parseSearchUrl, paths, type ProjectTab } from './routes';
import { KEYS, useShortcut } from './shortcuts';
import { skipNextExit } from '../ui/motion';

export const LAST_ROUTE_KEY = 'gp.lastRoute';

function readLastRoute(): string | null {
  try {
    const v = localStorage.getItem(LAST_ROUTE_KEY);
    return v && v.startsWith('/') && !v.startsWith('/settings') && !v.startsWith(paths.menubar) ? v : null;
  } catch {
    return null;
  }
}

function saveLastRoute(path: string) {
  try {
    localStorage.setItem(LAST_ROUTE_KEY, path);
  } catch {
  }
}

function SettingsLink({ page, back }: { page?: string; back: string }) {
  const [, navigate] = useLocation();
  useEffect(() => {
    openSettings(resolveSettingsPage(page));
    navigate(back, { replace: true });
  }, [page, back, navigate]);
  return null;
}

function ProjectRoute({ slug, tab }: { slug: string; tab?: string }) {
  return <ProjectScreen slug={slug} tab={isTab(tab) ? tab : 'timeline'} />;
}

export function App() {
  const settings = useSettings();
  useDockBadge();
  useAppIcon();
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
  const boot = useRef({ path: loc, last: readLastRoute(), done: false });
  useEffect(() => {
    if (onSettingsRoute) return;
    const here = loc + (search ? `?${search}` : '');
    lastScreen.current = here;
    if (loc !== paths.menubar) saveLastRoute(here);
  }, [loc, search, onSettingsRoute]);
  const openTo = settings.data?.open_to;
  useEffect(() => {
    const b = boot.current;
    if (b.done || !openTo) return;
    b.done = true;
    if (b.path !== paths.home) return;
    const target = openTo === 'inbox' ? paths.inbox : openTo === 'last' ? b.last : null;
    if (target && target !== paths.home) navigate(target, { replace: true });
  }, [openTo, navigate]);

  const actions = useMemo(() => ({ openNewProject: () => setNewProject(true), openSearch: openTopSearch }), []);

  const s = settings.data;
  useEffect(() => {
    const t = themeFrom(s);
    applyTheme(t);
    if (s) void native.setWindowOpacity(windowOpacity(t));
  }, [s?.appearance, s?.accent, s?.reduce_motion, s?.window_opacity]);

  useEffect(() => {
    if (s) applyUiZoom(s.ui_scale);
  }, [s?.ui_scale]);

  const qc = useQueryClient();
  const patchSettings = usePatchSettings();
  const saveScale = (v: number) => {
    applyUiZoom(v);
    patchSettings.mutate({ ui_scale: v }, { onSuccess: (fresh) => qc.setQueryData(['settings'], fresh) });
  };
  useShortcut(KEYS.textBigger, () => s && saveScale(nextScale(s.ui_scale, 1)), { when: canZoom });
  useShortcut(KEYS.textSmaller, () => s && saveScale(nextScale(s.ui_scale, -1)), { when: canZoom });
  useShortcut(KEYS.textReset, () => saveScale(100), { when: canZoom });

  useEffect(() => onNavigate((path) => navigate(path)), [navigate]);

  useShortcut(KEYS.search, openTopSearch);
  useShortcut('/', openTopSearch);
  useShortcut(KEYS.settings, () => openSettings());
  useShortcut(KEYS.newProject, () => setNewProject(true));
  useShortcut(KEYS.newTask, () => slug && openNewTask(slug), { when: () => !!slug && !archivedView });
  const tabKey = (tab: ProjectTab) => () => slug && navigate(paths.project(slug, tab));
  const onTabs = { when: () => !!slug && !loc.endsWith('/settings') };
  useShortcut(KEYS.timeline, tabKey('timeline'), onTabs);
  useShortcut(KEYS.list, tabKey('list'), onTabs);
  useShortcut(KEYS.updates, tabKey('updates'), onTabs);
  useShortcut(KEYS.undo, () => {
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
