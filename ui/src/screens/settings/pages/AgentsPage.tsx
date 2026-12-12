import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../../api/client';
import { useAgentTokens, type AgentToken } from '../../../api/hooks';
import { fmtAgo } from '../../../lib/format';
import { Toggle } from '../../../ui';
import { RowPanel, SettingRow } from '../rows';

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

function usedBy(t: AgentToken, now: Date): string {
  const apps = t.names.filter((n) => n.status === 'allowed').map((n) => n.name);
  if (!t.lastUsedAt) return apps.length ? apps.join(', ') : 'Not used yet';
  return `${apps.length ? apps.join(', ') : 'Used'} · ${agoLong(t.lastUsedAt, now)}`;
}

function TokenCard({ t, i, now }: { t: AgentToken; i: number; now: Date }) {
  const qc = useQueryClient();
  const [error, setError] = useState('');
  const run = useMutation({
    mutationFn: ({ path, body }: { path: string; body: unknown }) => api<AgentToken>('POST', `/api/agents/tokens/${encodeURIComponent(t.id)}/${path}`, body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['agentTokens'] }),
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not save'),
  });
  const pending = t.names.filter((n) => n.status === 'pending');
  const denied = t.names.filter((n) => n.status === 'denied');
  return (
    <div className={`gp-set-app${pending.length ? ' gp-set-app--ask' : ''}`} role="group" aria-label={t.label}>
      <div className="gp-set-app__row">
        <span className="gp-set-app__avatar" style={{ background: `var(--gp-p${(i % 8) + 1})` }} aria-hidden="true">
          {initials(t.label)}
        </span>
        <span className="gp-set-app__text">
          <b dir="auto">{t.label}</b>
          <span dir="auto">{t.revokedAt ? 'Switched off' : usedBy(t, now)}</span>
        </span>
        <Toggle label={t.label} checked={!t.revokedAt} onChange={(on) => run.mutate({ path: 'revoke', body: { revoked: !on } })} />
      </div>
      {pending.map((n) => (
        <div key={n.norm} className="gp-set-app__ask">
          <span dir="auto">“{n.name}” wants access</span>
          <span className="gp-set-app__ask-actions">
            <button type="button" className="gp-set__btn" aria-label={`Block ${n.name}`} onClick={() => run.mutate({ path: 'decide', body: { norm: n.norm, status: 'denied' } })}>
              Block
            </button>
            <button type="button" className="gp-set__btn gp-set__btn--primary" aria-label={`Allow ${n.name}`} onClick={() => run.mutate({ path: 'decide', body: { norm: n.norm, status: 'allowed' } })}>
              Allow
            </button>
          </span>
        </div>
      ))}
      {denied.length > 0 && (
        <p className="gp-set-app__note" dir="auto">
          Blocked: {denied.map((n) => n.name).join(', ')}
        </p>
      )}
      {t.legacy && <p className="gp-set-app__note">The one token every app shared before per-app tokens. Retire it once every app has its own token.</p>}
      {error && (
        <p className="gp-set-row__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function ConnectedApps() {
  const tokens = useAgentTokens();
  const now = new Date();
  const list = [...(tokens.data ?? [])].sort((a, b) => Number(b.names.some((n) => n.status === 'pending')) - Number(a.names.some((n) => n.status === 'pending')));
  return (
    <section className="gp-set-group" aria-label="Connected apps">
      <h3 className="gp-set-group__title">Connected apps</h3>
      <div className="gp-set-apps">
        {list.map((t, i) => (
          <TokenCard key={t.id} t={t} i={i} now={now} />
        ))}
        {tokens.data?.length === 0 && <p className="gp-set-empty">No apps connected yet</p>}
      </div>
      <p className="gp-set__note">Switching an app off stops its token at once. It can't stop malware already running on this Mac, which could read tokens from other apps' settings files.</p>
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
