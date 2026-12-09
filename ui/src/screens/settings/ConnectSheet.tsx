import { useState } from 'react';
import { useMcpConnect } from '../../api/hooks';
import { Button, Segmented, Sheet } from '../../ui';
import { CLIENTS, Mono, type Client } from './AppSettings';

export function ConnectSheet({ onClose }: { onClose: () => void }) {
  const connect = useMcpConnect();
  const [client, setClient] = useState<Client>('claudeCode');
  const c = CLIENTS.find((x) => x.value === client)!;
  const snippet = connect.data?.snippets[client];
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
        {snippet !== undefined ? <Mono text={snippet} /> : <div className="gp-set__mono" />}
        <p className="gp-set__note">Includes your access token.</p>
      </div>
    </Sheet>
  );
}
