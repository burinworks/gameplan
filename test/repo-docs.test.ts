import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { npmPackages } from '../scripts/acknowledgements.mjs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

describe('repo docs the About page links to', () => {
  it.each(['PRIVACY.md', 'LICENSE', 'ACKNOWLEDGEMENTS.md', 'SECURITY.md'])('%s exists', (f) => {
    expect(existsSync(new URL(`../${f}`, import.meta.url))).toBe(true);
  });

  it('the issue templates the About page opens exist', () => {
    for (const t of ['bug_report.yml', 'feedback.yml']) expect(read(`.github/ISSUE_TEMPLATE/${t}`)).toMatch(/^name: /m);
  });

  it('ACKNOWLEDGEMENTS.md lists every runtime package at its installed version', () => {
    const doc = read('ACKNOWLEDGEMENTS.md');
    for (const p of npmPackages()) expect(doc, `${p.name} — run node scripts/acknowledgements.mjs`).toContain(`[${p.name}](${p.url}) | ${p.version} |`);
  });
});
