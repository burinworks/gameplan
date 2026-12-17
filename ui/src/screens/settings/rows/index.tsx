import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { ApiError } from '../../../api/client';
import { usePatchSettings, useSettings } from '../../../api/hooks';
import type { PublicSettings } from '../../../api/types';
import { errorLine } from '../../../lib/format';
import { Tooltip } from '../../../ui';
import { Tile } from '../icons';
import { agentsRows } from './agents';
import { appearanceRows } from './appearance';
import { dataRows } from './data';
import { dateTimeRows } from './datetime';
import { generalRows } from './general';
import { introRows } from './intro';
import { notificationsRows } from './notifications';
import { shortcutsRows } from './shortcuts';
import { storageRows } from './storage';
import { tasksRows } from './tasks';
import { updatesRows } from './updates';
import type { RowCtx, RowDef, RowId, SettingsBody } from './types';

export const ROWS: RowDef[] = [...generalRows, ...introRows, ...updatesRows, ...appearanceRows, ...dateTimeRows, ...notificationsRows, ...shortcutsRows, ...tasksRows, ...agentsRows, ...storageRows, ...dataRows];

export const HighlightContext = createContext('');

export function useSaveSettings(onError: (msg: string) => void) {
  const qc = useQueryClient();
  const patch = usePatchSettings({ inlineError: true });
  return (body: SettingsBody, after?: () => void): Promise<boolean> => {
    onError('');
    return patch.mutateAsync(body).then(
      (fresh) => {
        qc.setQueryData(['settings'], fresh);
        after?.();
        return true;
      },
      (e: Error) => {
        onError(errorLine(e instanceof ApiError ? e : { code: 'internal', message: e.message }));
        return false;
      },
    );
  };
}

function marked(text: string, q: string) {
  const at = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (at < 0) return null;
  return (
    <>
      {text.slice(0, at)}
      <mark className="gp-set-mark">{text.slice(at, at + q.length)}</mark>
      {text.slice(at + q.length)}
    </>
  );
}

export function Highlight({ text, keywords = [] }: { text: string; keywords?: string[] }) {
  const q = useContext(HighlightContext).trim();
  const inLabel = marked(text, q);
  if (inLabel || !q) return inLabel ?? <>{text}</>;
  const kw = keywords.find((k) => k.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      {text}
      {kw && <span className="gp-set-row__kw">{marked(kw, q)}</span>}
    </>
  );
}

export function RowShell({ def, disabled, error, tone, sub, children }: { def: RowDef; disabled: boolean; error?: string; tone?: 'bad'; sub?: ReactNode; children: ReactNode }) {
  const label = (
    <span className="gp-set-row__label" dir="auto">
      <Highlight text={def.label} keywords={def.keywords} />
    </span>
  );
  return (
    <div className={`gp-set-row${tone ? ` gp-set-row--${tone}` : ''}`} data-row={def.id} aria-disabled={disabled || undefined}>
      <span className="gp-set-row__lead">
        <Tile name={def.icon} colour={def.tile} />
        {sub ? (
          <span className="gp-set-row__labels">
            {def.tooltip ? <Tooltip label={def.tooltip}>{label}</Tooltip> : label}
            <span className="gp-set-row__sub">{sub}</span>
          </span>
        ) : def.tooltip ? (
          <Tooltip label={def.tooltip}>{label}</Tooltip>
        ) : (
          label
        )}
      </span>
      <span className="gp-set-row__control">
        {error && (
          <span className="gp-set-row__error" role="alert" dir="auto">
            {error}
          </span>
        )}
        {children}
      </span>
    </div>
  );
}

function Row({ def, s }: { def: RowDef; s: PublicSettings }) {
  const [error, setError] = useState('');
  const save = useSaveSettings(setError);
  const off = def.useDisabled?.() ?? false;
  const disabled = (def.disabled?.(s) ?? false) || off;
  const tone = def.useTone?.();
  const ctx: RowCtx = {
    s,
    save,
    set: (k, v) => void save({ [k]: v } as SettingsBody),
    setError,
    error: error || undefined,
    disabled,
  };
  return (
    <RowShell def={def} disabled={disabled} error={error || undefined} tone={tone} sub={def.sub?.(s)}>
      {def.render(ctx)}
    </RowShell>
  );
}

export function SettingRow({ id }: { id: RowId }) {
  const s = useSettings().data;
  const def = ROWS.find((r) => r.id === id);
  const gone = def?.useHidden?.() ?? false;
  if (!def || !s || gone || def.hidden?.(s)) return null;
  return <Row def={def} s={s} />;
}

export function RowPanel({ title, label, children }: { title?: string; label?: string; children: ReactNode }) {
  return (
    <section className="gp-set-group" aria-label={title ?? label}>
      {title && <h3 className="gp-set-group__title">{title}</h3>}
      <div className="gp-set-panel">{children}</div>
    </section>
  );
}
