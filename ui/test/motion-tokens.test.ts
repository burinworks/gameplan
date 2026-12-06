import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..');
const SRC = join(ROOT, 'ui', 'src');
const TOKENS = join(SRC, 'styles', 'tokens.css');
const BASE = join(SRC, 'styles', 'base.css');

function cssFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return cssFiles(p);
    return p.endsWith('.css') ? [p] : [];
  });
}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
}

describe('motion tokens', () => {
  it('no raw time values in component css', () => {
    const bad: string[] = [];
    for (const file of cssFiles(SRC)) {
      if (file === TOKENS) continue;
      stripComments(readFileSync(file, 'utf8'))
        .split('\n')
        .forEach((line, i) => {
          if (/(?<![\w-])\d*\.?\d+m?s\b/.test(line)) bad.push(`${relative(ROOT, file)}:${i + 1}`);
        });
    }
    expect(bad).toEqual([]);
  });

  it('motion tokens exist', () => {
    const css = readFileSync(TOKENS, 'utf8');
    const want: Record<string, string> = {
      '--gp-ease-out': 'cubic-bezier(0.23, 1, 0.32, 1)',
      '--gp-ease-in-out': 'cubic-bezier(0.77, 0, 0.175, 1)',
      '--gp-ease-drawer': 'cubic-bezier(0.32, 0.72, 0, 1)',
      '--gp-d-press': '100ms',
      '--gp-d-1': '120ms',
      '--gp-d-2': '160ms',
      '--gp-d-3': '220ms',
      '--gp-d-seg': '200ms',
      '--gp-d-tip': '125ms',
      '--gp-stagger': '50ms',
      '--gp-press-scale': '0.97',
      '--gp-pop-scale': '0.97',
      '--gp-shift': '1',
      '--gp-fast': 'var(--gp-d-2) var(--gp-ease-out)',
      '--gp-pane': 'var(--gp-d-3) var(--gp-ease-drawer)',
    };
    for (const [name, value] of Object.entries(want)) expect(css).toContain(`${name}: ${value};`);
    expect(css).not.toMatch(/--gp-ease:/);
  });

  it('reduced motion keeps fades', () => {
    const css = readFileSync(BASE, 'utf8');
    const block = css.slice(css.indexOf('prefers-reduced-motion'));
    const body = block.slice(0, block.indexOf('}\n}') + 3);
    expect(body).toContain('--gp-press-scale: 1;');
    expect(body).toContain('--gp-pop-scale: 1;');
    expect(body).toContain('--gp-shift: 0;');
    expect(body).not.toContain('0ms');
  });

  it('reduced motion keeps only fade and colour transitions', () => {
    const css = readFileSync(BASE, 'utf8');
    const block = css.slice(css.indexOf('prefers-reduced-motion'));
    const rule = /transition-property:([^;]+)!important;/.exec(block)?.[1] ?? '';
    const props = rule.split(',').map((p) => p.trim());
    expect(props).toContain('opacity');
    for (const moving of ['transform', 'width', 'height', 'left', 'grid-template-rows', 'all']) expect(props).not.toContain(moving);
    expect(block).toMatch(/gp-todo\[data-state='closing'\][^}]*animation:\s*gp-todo-fade/);
  });
});
