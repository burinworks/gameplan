import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Reads the token values straight from tokens.css, so a token change re-checks the contrast.
const src = (file: string) => readFileSync(join(process.cwd(), 'ui/src', file), 'utf8');
const css = src('styles/tokens.css');

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`no ${selector} block`);
  const body = css.slice(start, css.indexOf('\n}', start));
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/--gp-([\w-]+):\s*([^;]+);/g)) out[m[1]!] = m[2]!.trim();
  return out;
}
const light = block(':root');
const dark = { ...light, ...block(":root[data-theme='dark']") };

type RGBA = [number, number, number, number];
function parse(v: string): RGBA {
  const hex = /^#([0-9a-f]{6})$/i.exec(v);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1]!.slice(i, i + 2), 16)).concat(1) as RGBA;
  const rgba = /^rgba?\(([^)]+)\)$/.exec(v);
  if (rgba) {
    const [r, g, b, a = '1'] = rgba[1]!.split(',').map((x) => x.trim());
    return [Number(r), Number(g), Number(b), Number(a)];
  }
  throw new Error(`not a colour: ${v}`);
}
const over = (fg: RGBA, bg: RGBA): RGBA => [0, 1, 2].map((i) => fg[i]! * fg[3] + bg[i]! * (1 - fg[3])).concat(1) as RGBA;
const lum = ([r, g, b]: RGBA) => {
  const c = (x: number) => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
};
const ratio = (a: RGBA, b: RGBA) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

/** The surfaces a button sits on: the window over the wall (sidebar, headers), the card and the solid panel. */
function surfaces(t: Record<string, string>): Record<string, RGBA> {
  const wall = parse(t.wall!);
  const win = over(parse(t.win!), wall);
  return { window: win, card: over(parse(t.card!), win), panelSolid: parse(t.panelSolid!), ...(t === light ? { white: [255, 255, 255, 1] as RGBA } : {}) };
}

const resolve = (t: Record<string, string>, name: string): string => {
  const v = t[name];
  if (!v) throw new Error(`token --gp-${name} is missing`);
  const ref = /^var\(--gp-([\w-]+)\)$/.exec(v);
  return ref ? resolve(t, ref[1]!) : v;
};

describe.each([
  ['light', light],
  ['dark', dark],
])('button contrast, %s', (_name, t) => {
  const bgs = surfaces(t);
  it.each(Object.keys(bgs))('on %s: label text ≥ 4.5:1 and icon glyph ≥ 3:1 over the button fill', (bg) => {
    const fill = over(parse(resolve(t, 'btnFill')), bgs[bg]!);
    expect(ratio(over(parse(resolve(t, 'btnText')), fill), fill)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(over(parse(resolve(t, 'btnIcon')), fill), fill)).toBeGreaterThanOrEqual(3);
  });
});

describe('button tokens', () => {
  it('button labels are semibold; buttons are filled, with no outline token left', () => {
    expect(light['fw-button']).toBe('var(--gp-fw-semibold)');
    expect(light.btnFill).toBe('var(--gp-sel)');
    expect(light.btnRing).toBeUndefined();
    expect(light.btnEdge).toBeUndefined();
  });
});

// The shared button primitives and the local styles that copy them: quiet text, field-weight
// outlines and medium labels made them hard to see.
const RULES: [file: string, selectors: string[]][] = [
  ['ui/primitives.css', ['.gp-btn', '.gp-btn--secondary', '.gp-btn--quiet', '.gp-btn--icon', '.gp-sheet__close']],
  ['pane/task-pane.css', ['.gp-tp__edit', '.gp-log__menu', '.gp-todo__menu', '.gp-todo__grip', '.gp-links__act', '.gp-links__add', '.gp-tp__plus']],
  ['pane/group-pane.css', ['.gp-gp__edit']],
  ['screens/project/project.css', ['.pj-add']],
  ['screens/project/filters.css', ['.pj-hbtn.gp-btn--secondary']],
  ['screens/project/project-settings.css', ['.ps-btn', '.ps-addrow']],
  ['screens/settings/settings.css', ['.gp-set__copy,\n.gp-set__btn']],
  ['screens/archive/archive.css', ['.ar__btn']],
];

function rule(file: string, selector: string): string {
  const text = src(file);
  const re = new RegExp(`(^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`);
  const m = re.exec(text);
  if (!m) throw new Error(`${selector} not found in ${file}`);
  return m[2]!;
}

describe('buttons are visible', () => {
  it.each(RULES.flatMap(([f, sels]) => sels.map((s) => [s.replace('\n', ' '), f, s] as const)))('%s uses the button text and weight, and has no border', (_label, file, selector) => {
    const body = rule(file, selector);
    expect(body).not.toMatch(/box-shadow:\s*inset 0 0 0 1px/);
    expect(body).not.toMatch(/border:\s*1px/);
    expect(body).not.toMatch(/color:\s*var\(--gp-text3\)/);
    expect(body).not.toMatch(/var\(--gp-fieldRing\)/);
    expect(body).not.toMatch(/font-weight:\s*var\(--gp-fw-medium\)/);
    if (/\bcolor:/.test(body)) expect(body).toMatch(/color:\s*var\(--gp-(btnText|btnIcon|text|onAccent)\)/);
  });
});
