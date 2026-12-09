import { useEffect, useRef, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../../ui/Icon';
import { MOTION, useDeferredClose } from '../../ui/motion';
import { trapTab } from '../../ui/Sheet';
import { Tile, type SettingsIcon } from './icons';
import { PAGE_COMPONENTS } from './pages';
import { closeSettings, setSettingsPage, SETTINGS_PAGES, useSettingsSheet, type SettingsPage } from './sheetState';
import './sheet.css';

const NAV_ICONS: Record<SettingsPage, SettingsIcon> = {
  general: 'gear',
  appearance: 'contrast',
  notifications: 'bell',
  shortcuts: 'keyboard',
  'date-time': 'calendar',
  tasks: 'listLines',
  agents: 'agent',
  data: 'database',
};

function Body({ page }: { page: SettingsPage }) {
  const root = useRef<HTMLDivElement>(null);
  const leave = useDeferredClose(closeSettings, MOTION.d2);
  const meta = SETTINGS_PAGES.find((p) => p.id === page)!;
  const Content = PAGE_COMPONENTS[page];

  const navMoved = useRef(true);
  useEffect(() => {
    if (!navMoved.current) return;
    navMoved.current = false;
    root.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
  }, [page]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      e.preventDefault();
      closeSettings();
      return;
    }
    if (root.current) trapTab(e, root.current);
  };

  const onNavKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const i = SETTINGS_PAGES.findIndex((p) => p.id === page);
    const next = SETTINGS_PAGES[(i + (e.key === 'ArrowDown' ? 1 : -1) + SETTINGS_PAGES.length) % SETTINGS_PAGES.length]!;
    navMoved.current = true;
    setSettingsPage(next.id);
  };

  return createPortal(
    <div className="gp-scrim gp-set-scrim" data-state={leave.closing ? 'closing' : 'open'} onMouseDown={(e) => e.target === e.currentTarget && leave.close()}>
      <div ref={root} className="gp-sheet gp-set-sheet" role="dialog" aria-modal="true" aria-label="Settings" tabIndex={-1} onKeyDown={onKeyDown}>
        <nav className="gp-set-nav" aria-label="Settings pages">
          <div className="gp-set-nav__list" role="tablist" aria-orientation="vertical" aria-label="Settings pages" onKeyDown={onNavKey}>
            {SETTINGS_PAGES.map((p) => (
              <button
                key={p.id}
                id={`gp-set-tab-${p.id}`}
                type="button"
                role="tab"
                aria-selected={p.id === page}
                aria-controls="gp-set-panel"
                tabIndex={p.id === page ? 0 : -1}
                className="gp-set-nav__item"
                onClick={() => setSettingsPage(p.id)}
              >
                <Tile name={NAV_ICONS[p.id]} colour={p.tile} size={22} />
                <span>{p.label}</span>
              </button>
            ))}
          </div>
        </nav>
        <div className="gp-set-main">
          <header className="gp-set-main__head">
            <h1 className="gp-set-main__title">{meta.label}</h1>
            <button type="button" className="gp-set-main__close" aria-label="Close settings" onClick={leave.close}>
              <Icon name="close" size={12} />
            </button>
          </header>
          <div className="gp-set-main__body" id="gp-set-panel" role="tabpanel" aria-labelledby={`gp-set-tab-${page}`}>
            <div className="gp-set-main__inner">{Content && <Content />}</div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function SettingsSheet() {
  const { open, page } = useSettingsSheet();
  return open ? <Body page={page} /> : null;
}
