import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DOC_PATH, render } from '../src/docs/state-machines.js';

describe('docs/state-machines.md', () => {
  it('matches the transition tables in the code (run npm run docs:machines)', () => {
    expect(readFileSync(DOC_PATH, 'utf8')).toBe(render());
  });

  it('points at files that exist', () => {
    const root = fileURLToPath(new URL('..', import.meta.url));
    const paths = [...render().matchAll(/`((?:src|ui|src-tauri)\/[\w./-]+)`/g)].map((m) => m[1]!);
    expect(paths.length).toBeGreaterThan(8);
    for (const p of paths) expect(existsSync(root + p), p).toBe(true);
  });
});
