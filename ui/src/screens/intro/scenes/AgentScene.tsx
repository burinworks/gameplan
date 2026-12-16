import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '../../../api/client';
import { useMcpConnect, useTask, type AgentClient, type AgentToken, type McpConnect } from '../../../api/hooks';
import type { UpdateRow } from '../../../api/types';
import { fmtDayDate } from '../../../lib/format';
import { today } from '../../../app/today';
import { Button, Chip, Segmented } from '../../../ui';
import '../../settings/settings.css';
import type { SceneCtx } from '../Intro';
import { introSound } from '../sound';

export type IntroClient = 'claudeCode' | 'codex' | 'geminiCli' | 'cursor';

export const INTRO_CLIENTS: { value: IntroClient; label: string; step: string }[] = [
  { value: 'claudeCode', label: 'Claude Code', step: 'Paste in your terminal' },
  { value: 'codex', label: 'Codex', step: 'Add to your Codex config' },
  { value: 'geminiCli', label: 'Gemini CLI', step: 'Paste in your terminal' },
  { value: 'cursor', label: 'Cursor', step: 'Add to your Cursor config' },
];

export const CLIENT_COLOURS: Record<string, string> = { 'Claude Code': '#D97757', Codex: '#10A37F', 'Gemini CLI': '#4285F4', Cursor: '#6E6E78' };

const POLL_MS = 2000;
const COPIED_MS = 1800;
const MASK = '••••••••••••';

export const agentPrompt = (demoExists: boolean): string =>
  demoExists ? 'Add a task "Write show notes" to Launch a podcast, due Friday, in Record the pilot.' : 'List my Gameplan projects.';

export function paint(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /("[^"\n]*")|(https?:\/\/[^\s"]+)|((?<=^|\s)--[\w-]+)|(^[a-z][\w-]*(?=\s))/gm;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const kind = m[1] ? 'q' : m[2] ? 'u' : m[3] ? 'f' : 'c';
    out.push(
      <span key={m.index} className={`intro-term__${kind}`}>
        {m[0]}
      </span>,
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const made = new Map<IntroClient, McpConnect & { id: string }>();

export function resetIntroTokens(): void {
  made.clear();
}

function selectAll(el: HTMLElement | null): void {
  if (!el) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function CopyBlock({ className, text, shown, children }: { className: string; text: () => Promise<string>; shown?: ReactNode; children?: ReactNode }) {
  const pre = useRef<HTMLPreElement>(null);
  const [note, setNote] = useState<'Copy' | 'Copied' | 'Press ⌘C'>('Copy');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const onCopy = async () => {
    const value = await text();
    const ok = await copyText(value);
    if (!ok) selectAll(pre.current);
    setNote(ok ? 'Copied' : 'Press ⌘C');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setNote('Copy'), COPIED_MS);
  };
  return (
    <div className={`gp-set__mono is-multi ${className}`}>
      <pre ref={pre} className="gp-set__code gp-selectable">
        {shown ?? children}
      </pre>
      <button type="button" className="gp-set__copy" onClick={() => void onCopy()}>
        {note}
      </button>
    </div>
  );
}

function ResultRow({ update }: { update: UpdateRow }) {
  const task = useTask(update.entityId);
  const t = task.data;
  const parts = [t?.project.name ?? update.project?.name, t?.milestone.name, t?.end ? `due ${fmtDayDate(t.end, today())}` : null].filter(Boolean);
  return (
    <div className="intro-agent__result">
      <span className="intro-agent__bar" style={{ ['--bar' as string]: t?.milestoneColor ?? 'var(--gp-accent)' }} aria-hidden="true" />
      <span className="intro-agent__text">
        <span className="intro-agent__title" dir="auto">
          {t?.title ?? update.label}
        </span>
        <span className="intro-agent__meta">{parts.join(' · ')}</span>
      </span>
      {(!t || t.status === 'review') && <Chip tone="review">Review</Chip>}
    </div>
  );
}

export function AgentScene({ ctx }: { ctx: SceneCtx }) {
  const qc = useQueryClient();
  const connect = useMcpConnect();
  const [client, setClient] = useState<IntroClient>('claudeCode');
  const [, bump] = useState(0);
  const [since] = useState(() => new Date().toISOString());
  const live = ctx.active;
  const c = INTRO_CLIENTS.find((x) => x.value === client)!;

  const agents = useQuery({ queryKey: ['intro', 'agents'], queryFn: () => api<AgentClient[]>('GET', '/api/agents'), refetchInterval: live ? POLL_MS : false, enabled: live });
  const tokens = useQuery({ queryKey: ['intro', 'tokens'], queryFn: () => api<AgentToken[]>('GET', '/api/agents/tokens'), refetchInterval: live ? POLL_MS : false, enabled: live });
  const updates = useQuery({
    queryKey: ['intro', 'updates', since],
    queryFn: () => api<UpdateRow[]>('GET', `/api/updates?actor=agents&since=${encodeURIComponent(since)}&limit=20`),
    refetchInterval: live ? POLL_MS : false,
    enabled: live,
  });

  const token = made.get(client);
  const base = connect.data;
  const masked = base ? (base.token ? base.snippets[client].split(base.token).join(MASK) : base.snippets[client]) : '';
  const snippet = token ? token.snippets[client] : masked;

  const command = async (): Promise<string> => {
    const have = made.get(client);
    if (have) return have.snippets[client];
    const fresh = await api<McpConnect & { id: string }>('POST', '/api/agents/tokens', { label: c.label });
    made.set(client, fresh);
    bump((n) => n + 1);
    void qc.invalidateQueries({ queryKey: ['intro', 'tokens'] });
    return fresh.snippets[client];
  };

  const pending = (tokens.data ?? []).flatMap((t) => t.names.filter((n) => n.status === 'pending' && n.firstSeen >= since).map((n) => ({ ...n, tokenId: t.id })))[0];
  const connected = (agents.data ?? []).find((a) => a.lastSeen >= since);
  const joined = connected?.name;
  useEffect(() => {
    if (joined && ctx.active) introSound.cue('connect');
  }, [joined, ctx.active]);
  const changes = updates.data ?? [];
  const created = changes.find((u) => u.entity === 'task' && u.kind === 'created');

  const allow = async () => {
    if (!pending) return;
    await api('POST', `/api/agents/tokens/${encodeURIComponent(pending.tokenId)}/decide`, { norm: pending.norm, status: 'allowed' });
    void qc.invalidateQueries({ queryKey: ['intro'] });
  };

  return (
    <div className="intro-col intro-col--agent">
      <section className="gp-set__panel intro-panel" aria-label="Connect an agent">
        <div className="gp-set__head">
          <h2 className="gp-set__h2">Connect an agent</h2>
        </div>
        <div className="intro-agent__clients">
          <Segmented label="Client" value={client} onChange={setClient} options={INTRO_CLIENTS.map((x) => ({ value: x.value, label: x.label }))} />
        </div>
        <div className="intro-step">
          <b>1</b>
          {c.step}
        </div>
        <CopyBlock className="intro-term" text={command} shown={paint(snippet)} />
        <div className="intro-step">
          <b>2</b>
          Then ask it
        </div>
        <CopyBlock className="intro-ask" text={async () => agentPrompt(!!ctx.onboarding?.demoExists)}>
          {agentPrompt(!!ctx.onboarding?.demoExists)}
        </CopyBlock>
        {created && <ResultRow update={created} />}
        <div className="intro-agent__status" role="status">
          {pending ? (
            <>
              <Chip tone="review">{pending.name} wants to connect</Chip>
              <Button variant="primary" label="Allow" onClick={() => void allow()} />
            </>
          ) : connected ? (
            <>
              <Chip tone="ok" dot>
                {connected.name} connected
              </Chip>
              {changes.length > 0 && (
                <Chip tone="review">
                  {changes.length} {changes.length === 1 ? 'change' : 'changes'} to review
                </Chip>
              )}
            </>
          ) : (
            <>
              <span className="intro-spin" aria-hidden="true" />
              <Chip>Waiting for {c.label}</Chip>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
