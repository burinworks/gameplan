import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useCreateAgentToken } from '../../api/hooks';
import { Button, Segmented, Sheet } from '../../ui';
import { CLIENTS, Mono, type Client } from './AppSettings';

export function ConnectSheet({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const create = useCreateAgentToken();
  const [client, setClient] = useState<Client>('claudeCode');
  const [made, setMade] = useState<{ client: Client; snippets: Record<Client, string> } | null>(null);
  const c = CLIENTS.find((x) => x.value === client)!;
  const label = client === 'other' ? 'Other app' : c.label;
  const snippet = made?.client === client ? made.snippets[client] : undefined;
  const make = () =>
    create.mutate(label, {
      onSuccess: (r) => {
        setMade({ client, snippets: r.snippets });
        void qc.invalidateQueries({ queryKey: ['agentTokens'] });
      },
    });
  return (
    <Sheet title="Connect an app" onClose={onClose} footer={<Button variant="primary" label="Done" onClick={onClose} />}>
      <div className="gp-set__stack gp-set-connect">
        <div className="gp-set__connect">
          <Segmented label="App" value={client} options={CLIENTS.map(({ value, label }) => ({ value, label }))} onChange={setClient} />
        </div>
        {c.note && (
          <p className="gp-set__note" dir="auto">
            {c.note}
          </p>
        )}
        {snippet !== undefined ? (
          <>
            <Mono text={snippet} />
            <p className="gp-set__note">This token is shown only now. The first time {c.label} connects, Gameplan asks you to allow it.</p>
          </>
        ) : (
          <div className="gp-set-connect__make">
            <p className="gp-set__note">Each app gets its own token, so you can switch one off without touching the others.</p>
            <Button variant="primary" label={`Create token for ${label}`} disabled={create.isPending} onClick={make} />
          </div>
        )}
      </div>
    </Sheet>
  );
}
