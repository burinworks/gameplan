import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import './styles/base.css';
import { createQueryClient } from './api/hooks';
import { startLive } from './api/live';
import { App } from './app/App';
import { paths } from './app/routes';
import { MenuBar } from './screens/menubar/MenuBar';
import { applyTheme } from './theme';

applyTheme({ appearance: 'system', accent: '#2F6BF0' });

// The menu bar popover is its own page: no sidebar, no window chrome, clear background.
const menubar = location.pathname === paths.menubar;
if (menubar) document.documentElement.dataset.surface = 'menubar';

const queryClient = createQueryClient();
const stopLive = startLive(queryClient);
import.meta.hot?.dispose(stopLive);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      {menubar ? <MenuBar /> : <App />}
    </QueryClientProvider>
  </StrictMode>,
);
