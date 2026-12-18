import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

describe('repo docs the About page links to', () => {
  it.each(['PRIVACY.md', 'LICENSE', 'ACKNOWLEDGEMENTS.md', 'SECURITY.md'])('%s exists', (f) => {
    expect(existsSync(new URL(`../${f}`, import.meta.url))).toBe(true);
  });

  it('the issue templates the About page opens exist', () => {
    for (const t of ['bug_report.yml', 'feedback.yml']) expect(read(`.github/ISSUE_TEMPLATE/${t}`)).toMatch(/^name: /m);
  });
});
