import { useState } from 'react';
import { useAgents, useSettings } from '../../../api/hooks';
import { fmtAgo } from '../../../lib/format';
import { Toggle } from '../../../ui';
import { RowPanel, SettingRow, useSaveSettings } from '../rows';

function agoLong(iso: string, now: Date): string {
  const min = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min} min ago`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} h ago`;
  const short = fmtAgo(iso, now);
  return short === 'yesterday' ? 'Yesterday' : short;
}

const initials = (name: string) => {
  const words = name.split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0]![0]! + words[1]![0]! : name.slice(0, 1)).toUpperCase();
};

function ConnectedApps() {
  const s = useSettings().data;
  const agents = useAgents();
  const [error, setError] = useState('');
  const save = useSaveSettings(setError);
  const now = new Date();
  if (!s) return null;
  const blocked = new Set(s.agent_blocklist);
  return (
    <section className="gp-set-group" aria-label="Connected apps">
      <h3 className="gp-set-group__title">Connected apps</h3>
      <div className="gp-set-apps">
        {(agents.data ?? []).map((a, i) => (
          <div key={a.name} className="gp-set-app" role="group" aria-label={a.name}>
            <span className="gp-set-app__avatar" style={{ background: `var(--gp-p${(i % 8) + 1})` }} aria-hidden="true">
              {initials(a.name)}
            </span>
            <span className="gp-set-app__text">
              <b dir="auto">{a.name}</b>
              <span>{agoLong(a.lastSeen, now)}</span>
            </span>
            <Toggle
              label={a.name}
              checked={!blocked.has(a.name)}
              onChange={(on) => void save({ agent_blocklist: on ? s.agent_blocklist.filter((n) => n !== a.name) : [...s.agent_blocklist, a.name] })}
            />
          </div>
        ))}
        {agents.data?.length === 0 && <p className="gp-set-empty">No apps connected yet</p>}
      </div>
      {error && (
        <p className="gp-set-row__error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

export function AgentsPage() {
  return (
    <div className="gp-set-cols">
      <div className="gp-set-col">
        <RowPanel title="Server">
          <SettingRow id="port" />
          <SettingRow id="connect" />
          <SettingRow id="mcp_token" />
        </RowPanel>
        <RowPanel title="Permissions">
          <SettingRow id="agents_need_review" />
          <SettingRow id="agents_require_reason" />
          <SettingRow id="agents_can_archive" />
          <SettingRow id="agents_can_create_projects" />
        </RowPanel>
      </div>
      <div className="gp-set-col">
        <ConnectedApps />
      </div>
    </div>
  );
}
