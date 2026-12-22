import type { PublicSettings } from '../../../api/types';
import { useSettings } from '../../../api/hooks';
import { RowPanel, SettingRow } from '../rows';
import { AgentsSection } from './AgentsSection';
import { TasksSection } from './TasksSection';

export function MenuBarDockPreview({ s }: { s: PublicSettings }) {
  return (
    <div className="gp-set-preview" aria-hidden="true">
      <div className="gp-set-preview__bar">
        {s.menu_bar_icon && (
          <span className="gp-set-preview__glyph" data-testid="menubar-glyph">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="4" y="4" width="16" height="16" rx="4.5" />
              <path d="M8 9h5M10 12h6M9 15h4" />
            </svg>
          </span>
        )}
        <span className="gp-set-preview__clock">Tue 14:30</span>
      </div>
      <div className="gp-set-preview__dock-wrap">
        <div className="gp-set-preview__dock">
          <span className="gp-set-preview__app" style={{ background: '#7A8B99' }} />
          <span className="gp-set-preview__app" style={{ background: '#3FA796' }} />
          <span className="gp-set-preview__app gp-set-preview__app--me">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--gp-accent)" strokeWidth="2.6" strokeLinecap="round">
              <path d="M5 7h8M9 12h10M7 17h6" />
            </svg>
            {s.dock_badge !== 'none' && (
              <span className="gp-set-preview__badge" data-testid="dock-badge">
                4
              </span>
            )}
          </span>
          <span className="gp-set-preview__app" style={{ background: '#B66AD0' }} />
        </div>
      </div>
    </div>
  );
}

export function MenuBarDockPanel() {
  const s = useSettings().data;
  return (
    <RowPanel title="Menu bar & Dock">
      {s && <MenuBarDockPreview s={s} />}
      <SettingRow id="menu_bar_icon" />
      <SettingRow id="dock_badge" />
    </RowPanel>
  );
}

export function GeneralPage() {
  return (
    <div className="gp-set-cols">
      <div className="gp-set-col">
        <section className="gp-set-section" aria-label="Launch">
          <h2 className="gp-set-section__title">Launch</h2>
          <RowPanel>
            <SettingRow id="open_at_login" />
            <SettingRow id="start_hidden" />
            <SettingRow id="open_to" />
          </RowPanel>
        </section>
        <section className="gp-set-section" aria-label="Updates">
          <h2 className="gp-set-section__title">Updates</h2>
          <RowPanel>
            <SettingRow id="auto_install_updates" />
            <SettingRow id="beta_updates" />
            <SettingRow id="update_check" />
          </RowPanel>
        </section>
        <TasksSection />
        <section className="gp-set-section" aria-label="Intro">
          <h2 className="gp-set-section__title">Intro</h2>
          <RowPanel>
            <SettingRow id="show_intro" />
            <SettingRow id="add_demo" />
          </RowPanel>
        </section>
      </div>
      <div className="gp-set-col">
        <AgentsSection />
      </div>
    </div>
  );
}
