import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { render } from '../src/docs/state-machines.js';

describe('docs/state-machines.md', () => {
  it('points at files that exist', () => {
    const root = fileURLToPath(new URL('..', import.meta.url));
    const paths = [...render().matchAll(/`((?:src|ui|src-tauri)\/[\w./-]+)`/g)].map((m) => m[1]!);
    expect(paths.length).toBeGreaterThan(8);
    for (const p of paths) expect(existsSync(root + p), p).toBe(true);
  });
});
