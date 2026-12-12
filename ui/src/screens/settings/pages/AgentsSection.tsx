import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../../api/client';
import { useAgentTokens, type AgentToken } from '../../../api/hooks';
import { fmtAgo } from '../../../lib/format';
import { Toggle, Tooltip } from '../../../ui';
import { Icon } from '../../../ui/Icon';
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

function TokenRow({ t, i, now }: { t: AgentToken; i: number; now: Date }) {
  const qc = useQueryClient();
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const done = { onSuccess: () => void qc.invalidateQueries({ queryKey: ['agentTokens'] }), onError: (e: Error) => setError(e.message || 'Could not save') };
  const run = useMutation({
    mutationFn: ({ path, body }: { path: string; body: unknown }) => api<AgentToken>('POST', `/api/agents/tokens/${encodeURIComponent(t.id)}/${path}`, body),
    ...done,
  });
  const remove = useMutation({ mutationFn: () => api<null>('DELETE', `/api/agents/tokens/${encodeURIComponent(t.id)}`), ...done });
  const pending = t.names.filter((n) => n.status === 'pending');
  const denied = t.names.filter((n) => n.status === 'denied');
  const sub = t.revokedAt ? 'Switched off' : usedBy(t, now);
  return (
    <div className={`gp-set-app${pending.length ? ' gp-set-app--ask' : ''}`} role="group" aria-label={t.label}>
      <div className="gp-set-app__row">
        <span className="gp-set-app__avatar" style={{ background: `var(--gp-p${(i % 8) + 1})` }} aria-hidden="true">
          {initials(t.label)}
        </span>
        <span className="gp-set-app__text">
          <b dir="auto">{t.label}</b>
          <span dir="auto">{denied.length ? `${sub} · Blocked: ${denied.map((n) => n.name).join(', ')}` : sub}</span>
        </span>
        {confirming ? (
          <span className="gp-set-app__confirm">
            <span>Delete?</span>
            <button type="button" className="gp-set__btn" onClick={() => setConfirming(false)}>
              Cancel
            </button>
            <button type="button" className="gp-set__btn gp-set__btn--danger" aria-label={`Confirm delete ${t.label}`} onClick={() => remove.mutate()}>
              Delete
            </button>
          </span>
        ) : (
          <>
            <Tooltip label="Delete">
              <button type="button" className="gp-set-app__delete" aria-label={`Delete ${t.label}`} onClick={() => setConfirming(true)}>
                <Icon name="trash" size={14} />
              </button>
            </Tooltip>
            <Toggle label={t.label} checked={!t.revokedAt} onChange={(on) => run.mutate({ path: 'revoke', body: { revoked: !on } })} />
          </>
        )}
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
      <div className="gp-set-panel gp-set-apps">
        {list.map((t, i) => (
          <TokenRow key={t.id} t={t} i={i} now={now} />
        ))}
        {tokens.data?.length === 0 && <p className="gp-set-empty">No apps connected yet</p>}
      </div>
    </section>
  );
}

export function AgentsSection() {
  return (
    <section className="gp-set-section" aria-label="AI Agents">
      <h2 className="gp-set-section__title">AI Agents</h2>
      <RowPanel title="Server">
        <SettingRow id="port" />
        <SettingRow id="connect" />
      </RowPanel>
      <ConnectedApps />
      <RowPanel title="Permissions">
        <SettingRow id="agents_need_review" />
        <SettingRow id="agents_require_reason" />
        <SettingRow id="agents_can_archive" />
        <SettingRow id="agents_can_create_projects" />
      </RowPanel>
    </section>
  );
}
