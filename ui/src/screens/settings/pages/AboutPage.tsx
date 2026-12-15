import { useState, type ReactNode } from 'react';
import { useSettings } from '../../../api/hooks';
import { REPO_URL, useBuildInfo } from '../../../shell/build';
import { isTauri, native } from '../../../shell/native';
import type { AppIconKind } from '../../../shell/appIcon';
import { Button, Checkbox, Sheet } from '../../../ui';
import { IconTile } from '../rows/appearance';

const AUTHOR = { name: 'Alexander Ikonnikov', url: 'https://github.com/cann1neof' };
const YEAR = 2026;

type Item = { label: string; href: string };

const doc = (file: string) => `${REPO_URL}/blob/main/${file}`;

const shipped = (file: string) => new URL(`/${file}`, window.location.origin).href;

const SUPPORT: Item[] = [
  { label: 'GitHub', href: REPO_URL },
  { label: 'Report a Bug', href: `${REPO_URL}/issues/new?template=bug_report.yml` },
  { label: 'Ideas & Questions', href: `${REPO_URL}/discussions` },
  { label: 'Send Feedback', href: `${REPO_URL}/issues/new?template=feedback.yml` },
  { label: 'Security Issue', href: `${REPO_URL}/security/advisories/new` },
];

const LEGAL: Item[] = [
  { label: 'Privacy', href: doc('PRIVACY.md') },
  { label: 'License', href: doc('LICENSE') },
  { label: 'Acknowledgements', href: doc('ACKNOWLEDGEMENTS.md') },
];

const legal = (): Item[] => (isTauri() ? [...LEGAL, { label: 'Third-Party Licenses', href: shipped('THIRD-PARTY-LICENSES.txt') }] : LEGAL);

function Out({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <a
      className={className}
      href={href}
      target="_blank"
      rel="noreferrer"
      onClick={(e) => {
        if (!isTauri()) return;
        e.preventDefault();
        void native.openUrl(href);
      }}
    >
      {children}
    </a>
  );
}

const revealAfter = () => 5 + Math.floor(Math.random() * 5);

function Links({ label, items }: { label: string; items: Item[] }) {
  return (
    <ul className="gp-about__links" aria-label={label}>
      {items.map((it) => (
        <li key={it.label}>
          <Out className="gp-about__link" href={it.href}>
            {it.label}
          </Out>
        </li>
      ))}
    </ul>
  );
}

function UninstallSheet({ name, onClose }: { name: string; onClose: () => void }) {
  const [wipe, setWipe] = useState(false);
  return (
    <Sheet
      title={`Uninstall ${name}?`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" label="Cancel" onClick={onClose} />
          <Button variant="primary" className="gp-btn--danger" label="Move to Trash" onClick={() => void native.uninstall(wipe)} />
        </>
      }
    >
      <div className="gp-set__stack">
        <p className="gp-set__sheet-text">
          {name} quits, moves itself to the Trash, and stops opening at login. Its notification permission is reset.
        </p>
        <label className="gp-about__wipe">
          <Checkbox checked={wipe} onChange={setWipe} label={`Also delete my data in ~/Library/Application Support/${name}`} />
          <span>
            Also delete my data in <code>~/Library/Application Support/{name}</code>
          </span>
        </label>
      </div>
    </Sheet>
  );
}

function Tools({ name }: { name: string }) {
  const [asking, setAsking] = useState(false);
  return (
    <section className="gp-about__tools" aria-label="Tools">
      <Button variant="primary" className="gp-btn--danger" label={`Uninstall ${name}…`} onClick={() => setAsking(true)} />
      {asking && <UninstallSheet name={name} onClose={() => setAsking(false)} />}
    </section>
  );
}

function Pill({ children }: { children: ReactNode }) {
  return (
    <span className="gp-about__tag" data-testid="channel-tag">
      {children}
    </span>
  );
}

export function AboutPage() {
  const b = useBuildInfo();
  const s = useSettings().data;
  const [clicks, setClicks] = useState(0);
  const [needed] = useState(revealAfter);
  const preview = b.channel !== 'beta' && b.channel !== 'stable';
  const showTools = preview || clicks >= needed;
  return (
    <section className="gp-about" aria-label={`About ${b.name}`}>
      <div className="gp-about__icon" aria-hidden="true">
        <IconTile kind={(s?.app_icon ?? 'default') as AppIconKind} accent={s?.accent ?? '#2F6BF0'} />
      </div>
      <h2 className="gp-about__name">{b.name}</h2>
      {b.tag && <Pill>{b.tag}</Pill>}
      <p className="gp-about__version" onClick={() => setClicks((n) => n + 1)}>
        {`Version ${b.fullVersion}`}
      </p>
      <p className="gp-about__line">
        Local-first game plan for projects, milestones, tasks and to-dos, with an MCP server for AI agents. Made by{' '}
        <Out href={AUTHOR.url}>{AUTHOR.name}</Out>
      </p>
      <Links label="Support" items={SUPPORT} />
      <Links label="Legal" items={legal()} />
      <Button variant="secondary" label={`Quit ${b.name}`} onClick={() => void native.quit()} />
      {showTools && <Tools name={b.name} />}
      <p className="gp-about__footer">{`© ${YEAR} ${AUTHOR.name} · MIT License · Provided as is, without warranty of any kind.`}</p>
    </section>
  );
}
