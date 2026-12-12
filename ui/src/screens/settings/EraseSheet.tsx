import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiError } from '../../api/client';
import { Button, Sheet } from '../../ui';

export const reloadHome = { go: () => window.location.assign('/') };

export function EraseSheet({ onClose }: { onClose: () => void }) {
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const erase = useMutation({
    mutationFn: () => api('POST', '/api/erase', { confirm: 'erase' }),
    onSuccess: () => reloadHome.go(),
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Could not erase'),
  });
  const ready = typed.trim().toLowerCase() === 'erase';
  return (
    <Sheet
      title="Erase all data?"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" label="Cancel" onClick={onClose} />
          <Button variant="primary" className="gp-btn--danger" label="Erase everything" disabled={!ready || erase.isPending} onClick={() => erase.mutate()} />
        </>
      }
    >
      <div className="gp-set__stack">
        <p className="gp-set__sheet-text">Every project, task, inbox item and log is deleted. Gameplan backs up first, so you can restore from Recent backups. Your settings stay.</p>
        <input
          className="gp-set-erase__field"
          aria-label="Type erase to confirm"
          placeholder="Type erase"
          autoComplete="off"
          spellCheck={false}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && ready && !erase.isPending && erase.mutate()}
        />
        {error && (
          <p className="gp-set-row__error" role="alert">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  );
}
