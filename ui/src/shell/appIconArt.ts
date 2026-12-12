export const PLATE = { x: 100, y: 100, size: 824, rx: 185 } as const;
export const BARS = [
  { x: 250, y: 318, w: 330 },
  { x: 388, y: 466, w: 386 },
  { x: 310, y: 614, w: 250 },
] as const;
const H = 92;
const R = 46;

const SHADOW = `<filter id="sh" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#000" flood-opacity="0.28"/></filter>`;
const CLIP = `<clipPath id="plate"><rect x="100" y="100" width="824" height="824" rx="185"/></clipPath>`;

export function wrap(defs: string, plateFill: string, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>${SHADOW}${CLIP}${defs}</defs>
  <rect x="100" y="100" width="824" height="824" rx="185" fill="${plateFill}" filter="url(#sh)"/>
  <g clip-path="url(#plate)">${body}</g>
</svg>`;
}

const bar = (i: number, attrs: string) => {
  const b = BARS[i]!;
  return `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${H}" rx="${R}" ${attrs}/>`;
};
const bars = (attrs: (i: number) => string) => [0, 1, 2].map((i) => bar(i, attrs(i))).join('');

export function plainSvg(plate: string, ink = '#fff'): string {
  return wrap('', plate, `<g fill="${ink}">${bars((i) => (i === 0 ? '' : `fill-opacity="${i === 1 ? 0.85 : 0.7}"`))}</g>`);
}

function glass(): string {
  return wrap(
    `<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#64D2FF"/><stop offset="1" stop-color="#5E5CE6"/></linearGradient>
     <linearGradient id="spec" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`,
    'url(#bg)',
    `<ellipse cx="512" cy="150" rx="520" ry="230" fill="url(#spec)"/>
     ${bars(() => 'fill="#fff" fill-opacity="0.55" stroke="#fff" stroke-opacity="0.9" stroke-width="6"')}`,
  );
}

function paper(): string {
  const lines = Array.from({ length: 11 }, (_, i) => `<line x1="100" x2="924" y1="${172 + i * 74}" y2="${172 + i * 74}" stroke="#9DB7D5" stroke-width="4" stroke-opacity="0.55"/>`).join('');
  return wrap(
    '',
    '#FFF8E7',
    `${lines}<line x1="196" x2="196" y1="100" y2="924" stroke="#E5484D" stroke-opacity="0.35" stroke-width="5"/>
     <g fill="#1F1F1F">${bars((i) => `fill-opacity="${[1, 0.85, 0.7][i]}"`)}</g>
     <line x1="642" x2="642" y1="250" y2="776" stroke="#E5484D" stroke-width="14" stroke-linecap="round"/>`,
  );
}

function sunset(): string {
  return wrap(
    `<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FF5F6D"/><stop offset="1" stop-color="#FFC371"/></linearGradient>`,
    'url(#bg)',
    `<circle cx="512" cy="940" r="250" fill="#FFE29A" fill-opacity="0.55"/>
     <g fill="#fff">${bars((i) => `fill-opacity="${[1, 0.9, 0.8][i]}"`)}</g>`,
  );
}

function aurora(): string {
  return wrap(
    `<filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="70"/></filter>`,
    '#0B1026',
    `<g filter="url(#blur)">
       <circle cx="260" cy="260" r="240" fill="#7F5AF0" fill-opacity="0.9"/>
       <circle cx="780" cy="420" r="220" fill="#2CB67D" fill-opacity="0.8"/>
       <circle cx="420" cy="820" r="260" fill="#00C2FF" fill-opacity="0.7"/>
     </g>
     <g fill="#fff">${bars((i) => `fill-opacity="${[0.95, 0.85, 0.75][i]}"`)}</g>`,
  );
}

function neon(): string {
  const colours = ['#FF2E97', '#00F0FF', '#FFE600'];
  return wrap(
    `<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#12002B"/><stop offset="1" stop-color="#3A0CA3"/></linearGradient>
     <filter id="glow" x="-30%" y="-80%" width="160%" height="260%"><feGaussianBlur stdDeviation="10" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`,
    'url(#bg)',
    `<line x1="100" x2="924" y1="790" y2="790" stroke="#FF2E97" stroke-width="6" stroke-opacity="0.8" filter="url(#glow)"/>
     <g fill="none" stroke-width="16" filter="url(#glow)">${bars((i) => `stroke="${colours[i]}"`)}</g>`,
  );
}

function pixel(): string {
  const colours = ['#06D6A0', '#FFD166', '#EF476F'];
  const cell = 46;
  const blocks = BARS.map((b, i) => {
    const n = Math.round(b.w / cell);
    return Array.from({ length: n }, (_, k) => `<rect x="${b.x + k * cell}" y="${b.y}" width="${cell - 6}" height="${H - 6}" fill="${colours[i]}"/>`).join('');
  }).join('');
  return wrap('', '#2B2D42', `<g shape-rendering="crispEdges">${blocks}</g>`);
}

function clay(): string {
  const colours = ['#7AE7C7', '#A0C4FF', '#C3A6FF'];
  return wrap(
    `<filter id="puff" x="-20%" y="-40%" width="140%" height="200%">
       <feDropShadow dx="0" dy="14" stdDeviation="12" flood-color="#B05C7A" flood-opacity="0.35"/>
     </filter>
     <linearGradient id="shine" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.7"/><stop offset="0.5" stop-color="#fff" stop-opacity="0"/></linearGradient>`,
    '#FFD6E0',
    `${bars((i) => `fill="${colours[i]}" filter="url(#puff)"`)}
     ${bars(() => 'fill="url(#shine)"')}`,
  );
}

function blueprint(): string {
  const grid = Array.from({ length: 17 }, (_, i) => {
    const p = 100 + i * 52;
    const w = i % 4 === 0 ? 3 : 1.5;
    return `<line x1="${p}" x2="${p}" y1="100" y2="924" stroke="#fff" stroke-opacity="0.22" stroke-width="${w}"/><line y1="${p}" y2="${p}" x1="100" x2="924" stroke="#fff" stroke-opacity="0.22" stroke-width="${w}"/>`;
  }).join('');
  const ticks = BARS.map((b) => {
    const y = b.y - 22;
    return `<line x1="${b.x}" x2="${b.x + b.w}" y1="${y}" y2="${y}"/><line x1="${b.x}" x2="${b.x}" y1="${y - 12}" y2="${y + 12}"/><line x1="${b.x + b.w}" x2="${b.x + b.w}" y1="${y - 12}" y2="${y + 12}"/>`;
  }).join('');
  return wrap(
    '',
    '#1E4E8C',
    `${grid}<g stroke="#fff" stroke-width="5" stroke-opacity="0.85">${ticks}</g>
     <g fill="none" stroke="#fff" stroke-width="10">${bars(() => '')}</g>`,
  );
}

function playbook(): string {
  return wrap(
    `<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2F5D46"/><stop offset="1" stop-color="#1C3A2C"/></linearGradient>
     <filter id="chalk" x="-10%" y="-30%" width="120%" height="160%"><feGaussianBlur stdDeviation="1.6"/></filter>`,
    'url(#bg)',
    `<rect x="100" y="100" width="824" height="824" rx="185" fill="none" stroke="#8B5A2B" stroke-width="44"/>
     <g fill="#F4F1E8" filter="url(#chalk)">${bars((i) => `fill-opacity="${[0.95, 0.85, 0.75][i]}"`)}</g>
     <g stroke="#F4F1E8" stroke-width="12" stroke-linecap="round" fill="none" stroke-opacity="0.85">
       <path d="M215 250 l46 46 M261 250 l-46 46"/>
       <circle cx="815" cy="760" r="34"/>
       <path d="M600 380 Q 700 330 740 410"/><path d="M712 392 l30 20 l6 -36"/>
     </g>`,
  );
}

function spectrum(): string {
  const bands = ['#E40303', '#FF8C00', '#FFED00', '#008026', '#004DFF', '#732982'];
  const h = 824 / bands.length;
  return wrap(
    '',
    bands[0]!,
    `${bands.map((c, i) => `<rect x="100" y="${100 + i * h}" width="824" height="${h + 1}" fill="${c}"/>`).join('')}
     <g fill="#fff" stroke="#1C1C1E" stroke-opacity="0.18" stroke-width="4">${bars(() => '')}</g>`,
  );
}

export const STYLED = { glass, paper, sunset, aurora, neon, pixel, clay, blueprint, playbook, spectrum } as const;
export type StyledIcon = keyof typeof STYLED;
