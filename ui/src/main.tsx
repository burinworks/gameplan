import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import './styles/base.css';
import { createQueryClient } from './api/hooks';
import { startLive } from './api/live';
import { App } from './app/App';
import { paths } from './app/routes';
import { Intro } from './screens/intro/Intro';
import { MenuBar } from './screens/menubar/MenuBar';
import { applyTheme } from './theme';

applyTheme({ appearance: 'system', accent: '#2F6BF0' });

const menubar = location.pathname === paths.menubar;
const intro = location.pathname === paths.intro;
if (menubar) document.documentElement.dataset.surface = 'menubar';
if (intro) document.documentElement.dataset.surface = 'intro';

const queryClient = createQueryClient();
if (!intro) {
  const stopLive = startLive(queryClient, menubar ? { url: '/events?notices=1' } : {});
  import.meta.hot?.dispose(stopLive);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      {intro ? <Intro /> : menubar ? <MenuBar /> : <App />}
    </QueryClientProvider>
  </StrictMode>,
);
