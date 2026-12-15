import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { licenseTexts, npmPackages, render } from '../scripts/third-party-licenses.mjs';

describe('third-party licenses', () => {
  it('reads every license, copying and notice file of a package', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gp-licenses-'));
    writeFileSync(join(dir, 'LICENSE-MIT'), 'MIT text\r\n');
    writeFileSync(join(dir, 'NOTICE'), 'Notice text\n');
    writeFileSync(join(dir, 'README.md'), 'not a license\n');
    expect(licenseTexts(dir)).toEqual(['MIT text', 'Notice text']);
    expect(licenseTexts(join(dir, 'missing'))).toEqual([]);
  });

  it('prints one text once for every package that shares it', () => {
    const out = render([
      { name: 'b', version: '2.0.0', license: 'MIT', texts: ['Same text'] },
      { name: 'a', version: '1.0.0', license: 'MIT', texts: ['Same text'] },
      { name: 'c', version: '3.0.0', license: 'Unlicense', texts: [] },
    ]);
    expect(out.match(/Same text/g)).toHaveLength(1);
    expect(out).toContain('a 1.0.0 (MIT)\nb 2.0.0 (MIT)');
    expect(out).toContain('c 3.0.0: Unlicense');
  });

  it('covers every runtime package and no development one', () => {
    const names = npmPackages().map((p) => p.name);
    for (const name of ['react', 'hono', 'zod', '@fontsource-variable/inter']) expect(names).toContain(name);
    for (const name of ['vitest', 'typescript', 'esbuild']) expect(names).not.toContain(name);
  });
});
