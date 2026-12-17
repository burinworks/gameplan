import type { WeekStart } from '../../../../../src/clock';
import { Select, Toggle } from '../../../ui';
import { TimeZoneSelect } from '../../../ui/TimeZoneSelect';
import '../../settings/settings.css';
import type { SceneCtx } from '../Intro';

const WEEK_STARTS = [
  { value: 'mon', label: 'Monday' },
  { value: 'sun', label: 'Sunday' },
  { value: 'sat', label: 'Saturday' },
];

export function SetScene({ ctx }: { ctx: SceneCtx }) {
  const c = ctx.choices;
  return (
    <div className="intro-col intro-col--set">
      <section className="gp-set__panel intro-panel" aria-label="Setup">
        <div className="intro-set">
          <div className="intro-set__row">
            <span className="intro-set__label">Open at login</span>
            <Toggle label="Open at login" checked={c.open_at_login} onChange={(open_at_login) => ctx.setChoices({ open_at_login })} />
          </div>
          <div className="intro-set__row">
            <span className="intro-set__label">Show in menu bar</span>
            <Toggle label="Show in menu bar" checked={c.menu_bar_icon} onChange={(menu_bar_icon) => ctx.setChoices({ menu_bar_icon })} />
          </div>
          <div className="intro-set__row">
            <span className="intro-set__label">Time zone</span>
            <TimeZoneSelect label="Time zone" value={c.time_zone} onChange={(time_zone) => ctx.setChoices({ time_zone })} />
          </div>
          <div className="intro-set__row">
            <span className="intro-set__label">Week starts on</span>
            <Select label="Week starts on" align="end" value={c.week_start} options={WEEK_STARTS} onChange={(v) => ctx.setChoices({ week_start: v as WeekStart })} />
          </div>
        </div>
      </section>
    </div>
  );
}
