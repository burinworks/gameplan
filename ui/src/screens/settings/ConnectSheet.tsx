import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useCreateAgentToken } from '../../api/hooks';
import { Button, Field, Sheet } from '../../ui';
import { CLIENTS, Mono, type Client } from './AppSettings';

const initials = (label: string) => {
  const w = label.split(/\s+/).filter(Boolean);
  return (w.length > 1 ? w[0]![0]! + w[1]![0]! : label.slice(0, 2)).toUpperCase();
};

export function ConnectSheet({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const create = useCreateAgentToken();
  const [client, setClient] = useState<Client>('claudeCode');
  const [name, setName] = useState('');
  const [made, setMade] = useState<{ client: Client; snippets: Record<Client, string> } | null>(null);
  const c = CLIENTS.find((x) => x.value === client)!;
  const other = client === 'other';
  const label = other ? name.trim() : c.label;
  const snippet = made?.client === client ? made.snippets[client] : undefined;
  const make = () =>
    label &&
    !create.isPending &&
    create.mutate(label, {
      onSuccess: (r) => {
        setMade({ client, snippets: r.snippets });
        void qc.invalidateQueries({ queryKey: ['agentTokens'] });
      },
    });
  return (
    <Sheet title="Connect an app" onClose={onClose} footer={<Button variant="primary" label="Done" onClick={onClose} />}>
      <div className="gp-set__stack gp-set-connect">
        <div className="gp-set-clients" role="radiogroup" aria-label="App">
          {CLIENTS.map((x, i) => (
            <button
              key={x.value}
              type="button"
              role="radio"
              aria-checked={x.value === client}
              className="gp-set-client"
              onClick={() => setClient(x.value)}
            >
              <span className="gp-set-client__mark" style={{ background: `var(--gp-p${(i % 8) + 1})` }} aria-hidden="true">
                {x.value === 'other' ? '+' : initials(x.label)}
              </span>
              <span className="gp-set-client__name">{x.label}</span>
            </button>
          ))}
        </div>
        {c.note && (
          <p className="gp-set__note" dir="auto">
            {c.note}
          </p>
        )}
        {snippet !== undefined ? (
          <>
            <Mono text={snippet} />
            <p className="gp-set__note">This token is shown only now. The first time {label} connects, Gameplan asks you to allow it.</p>
          </>
        ) : (
          <div className="gp-set-connect__make">
            {other && <Field label="App name" placeholder="App name" value={name} onChange={setName} onEnter={make} autoFocus />}
            <p className="gp-set__note">Each app gets its own token, so you can switch one off or delete it without touching the others.</p>
            <Button variant="primary" label={label ? `Create token for ${label}` : 'Create token'} disabled={create.isPending || !label} onClick={make} />
          </div>
        )}
      </div>
    </Sheet>
  );
}
