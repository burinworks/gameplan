import { createContext, useContext } from 'react';

export interface AppActions {
  openNewProject: () => void;
  openSearch: () => void;
}

export const AppActionsContext = createContext<AppActions>({ openNewProject: () => {}, openSearch: () => {} });

export function useAppActions(): AppActions {
  return useContext(AppActionsContext);
}
