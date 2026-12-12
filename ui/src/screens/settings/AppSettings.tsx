import { type WeekStart } from '../../../../src/clock';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { ApiError } from '../../api/client';
import { useAgents, useBackup, useBackupNow, useInfo, useMcpConnect, usePatchSettings, useRotateToken, useSettings, type McpConnect } from '../../api/hooks';
import type { PublicSettings } from '../../api/types';
import { DATE_FORMATS, errorLine, fmtAgo, fmtPattern, systemDatePattern } from '../../lib/format';
import { applyTheme } from '../../theme';
import { useDraft } from '../../lib/draft';
import { Button, Field, Page, Segmented, Select, Sheet, Toggle, Tooltip } from '../../ui';
import '../../ui/primitives.css';
import { native } from '../../shell/native';
import './settings.css';

export const SAMPLE_DAY = new Date(2026, 11, 31);


export function dbFolder(dbPath: string): string {
  const dir = dbPath.replace(/[\\/][^\\/]*$/, '') || dbPath;
  return dir.replace(/^(\/Users\/[^/]+|\/home\/[^/]+|[A-Za-z]:\\Users\\[^\\]+)(?=[\\/]|$)/, '~');
}

export type Client = keyof McpConnect['snippets'];

export const CLIENTS: { value: Client; label: string; note?: string }[] = [
  { value: 'claudeCode', label: 'Claude Code' },
  { value: 'codex', label: 'Codex' },
  { value: 'cursor', label: 'Cursor' },
  { value: 'geminiCli', label: 'Gemini CLI' },
  { value: 'claudeDesktop', label: 'Claude Desktop' },
  { value: 'chatgpt', label: 'ChatGPT', note: 'Needs an HTTPS tunnel to this Mac' },
  { value: 'other', label: 'Other' },
];

const MIN_PORT = 1024;
const MAX_PORT = 65535;

export const copy = (text: string) => void navigator.clipboard?.writeText(text).catch(() => undefined);



export function Mono({ text }: { text: string }) {
  return (
    <div className={`gp-set__mono${text.includes('\n') ? ' is-multi' : ''}`}>
      <pre className="gp-set__code gp-selectable">{text}</pre>
      <button type="button" className="gp-set__copy" onClick={() => copy(text)}>
        Copy
      </button>
    </div>
  );
}

export function TextSetting({ label, value, onSave }: { label: string; value: string; onSave: (v: string) => Promise<unknown> }) {
  const d = useDraft(value, (v) => {
    const t = v.trim();
    return t && t !== value ? onSave(t) : Promise.reject(new Error('nothing to save'));
  });
  return (
    <div className="gp-set__text" onBlur={d.bind.onBlur} onFocus={d.bind.onFocus} onKeyDown={(e) => !e.nativeEvent.isComposing && d.bind.onKeyDown(e)}>
      <Field label={label} value={d.value} onChange={d.set} />
    </div>
  );
}

export function Endpoint({ endpoint, port, configured, onSave }: { endpoint: string; port: number; configured: number; onSave: (p: number) => Promise<boolean> }) {
  const at = endpoint.lastIndexOf(`:${port}`);
  const head = at >= 0 ? endpoint.slice(0, at + 1) : `${endpoint.replace(/\/mcp$/, '')}:`;
  const tail = at >= 0 ? endpoint.slice(at + 1 + String(port).length) : '/mcp';
  const d = useDraft(String(configured), (v) => {
    const n = Number(v.trim());
    if (!Number.isInteger(n) || n < MIN_PORT || n > MAX_PORT) return Promise.reject(new Error('bad port'));
    if (n === configured) return Promise.reject(new Error('nothing to save'));
    return onSave(n).then((ok) => (ok ? true : Promise.reject(new Error('refused'))));
  });
  const n = Number(d.value);
  const invalid = d.value.trim() !== '' && (!Number.isInteger(n) || n < MIN_PORT || n > MAX_PORT);
  return (
    <div className="gp-set__stack">
      <div className="gp-set__mono gp-set__endpoint">
        <span className="gp-set__code gp-selectable">
          {head.replace(/^https?:\/\//, '')}
          <input
            className="gp-set__port num"
            aria-label="Port"
            inputMode="numeric"
            aria-invalid={invalid || undefined}
            value={d.value}
            size={5}
            maxLength={5}
            onChange={(e) => d.set(e.target.value.replace(/[^0-9]/g, ''))}
            onFocus={d.bind.onFocus}
            onBlur={d.bind.onBlur}
            onKeyDown={(e) => !e.nativeEvent.isComposing && d.bind.onKeyDown(e)}
          />
          {tail}
        </span>
        <button type="button" className="gp-set__copy" onClick={() => copy(`${head}${configured}${tail}`)}>
          Copy
        </button>
      </div>
      {invalid && <p className="gp-set__note gp-set__note--risk">Use a port from 1024 to 65535</p>}
      {!invalid && configured !== port && <p className="gp-set__note">{`Restart Gameplan to use port ${configured}`}</p>}
    </div>
  );
}

export function RotateSheet({ onClose, onRotate, busy }: { onClose: () => void; onRotate: () => void; busy: boolean }) {
  return (
    <Sheet
      title="Rotate the MCP token?"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" label="Cancel" onClick={onClose} />
          <Button variant="primary" label="Rotate token" disabled={busy} onClick={onRotate} />
        </>
      }
    >
      <p className="gp-set__sheet-text">Connected agents stop working until you copy the new connect command into each of them.</p>
    </Sheet>
  );
}

export function agoLong(iso: string, now: Date): string {
  const min = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min} min ago`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} h ago`;
  const short = fmtAgo(iso, now);
  return short === 'yesterday' ? 'Yesterday' : short;
}
