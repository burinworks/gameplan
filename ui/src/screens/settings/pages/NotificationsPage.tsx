import { RowPanel, SettingRow } from '../rows';
import { SettingsGlyph } from '../icons';

function SampleBanner() {
  return (
    <div className="gp-set-notice" data-testid="notice-sample" aria-hidden="true">
      <span className="gp-set-notice__app">
        <SettingsGlyph name="bell" size={14} />
      </span>
      <span className="gp-set-notice__text">
        <span className="gp-set-notice__top">
          <b>Due today</b>
          <span className="num">09:00</span>
        </span>
        <span>README quickstart</span>
        <span className="gp-set-notice__meta">mcp-pipe · M4 Launch</span>
      </span>
    </div>
  );
}

export function NotificationsPage() {
  return (
    <>
      <SampleBanner />
      <div className="gp-set-cols">
        <div className="gp-set-col">
          <RowPanel title="Reminders">
            <SettingRow id="notify_reminders" />
            <SettingRow id="notify_due" />
            <SettingRow id="notify_reminders_time" />
            <SettingRow id="notify_reminders_excluded" />
          </RowPanel>
          <RowPanel title="Daily summary">
            <SettingRow id="notify_summary" />
            <SettingRow id="notify_summary_time" />
            <SettingRow id="notify_summary_excluded" />
          </RowPanel>
        </div>
        <div className="gp-set-col">
          <RowPanel title="Alerts">
            <SettingRow id="notify_overdue" />
            <SettingRow id="notify_review" />
          </RowPanel>
          <SettingRow id="notify_follow_focus" />
        </div>
      </div>
    </>
  );
}
