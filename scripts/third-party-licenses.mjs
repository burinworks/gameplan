import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const LICENSE_FILE = /^(licen[sc]e|copying|unlicense|notice)/i;

export function licenseTexts(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((f) => f.isFile() && LICENSE_FILE.test(f.name))
    .map((f) => f.name)
    .sort()
    .map((name) => readFileSync(join(dir, name), 'utf8').replace(/\r\n/g, '\n').trim())
    .filter(Boolean);
}

export function npmPackages(dir = root) {
  const lock = JSON.parse(readFileSync(join(dir, 'package-lock.json'), 'utf8'));
  return Object.entries(lock.packages)
    .filter(([path, p]) => path && !p.dev && !p.devOptional && existsSync(join(dir, path)))
    .map(([path, p]) => {
      const pkg = JSON.parse(readFileSync(join(dir, path, 'package.json'), 'utf8'));
      return { name: pkg.name, version: p.version, license: String(pkg.license ?? p.license ?? 'see project'), texts: licenseTexts(join(dir, path)) };
    });
}

export function rustCrates(dir = root) {
  const meta = JSON.parse(
    execFileSync('cargo', ['metadata', '--format-version', '1', '--filter-platform', 'aarch64-apple-darwin', '--manifest-path', join(dir, 'src-tauri', 'Cargo.toml')], {
      maxBuffer: 256 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'inherit'],
    }).toString(),
  );
  const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
  const shipped = new Set();
  const walk = (id) => {
    if (shipped.has(id)) return;
    shipped.add(id);
    for (const d of nodes.get(id).deps) if (d.dep_kinds.some((k) => k.kind === null)) walk(d.pkg);
  };
  walk(meta.resolve.root);
  shipped.delete(meta.resolve.root);
  return meta.packages
    .filter((p) => shipped.has(p.id))
    .map((p) => ({ name: p.name, version: p.version, license: p.license ?? 'see project', texts: licenseTexts(dirname(p.manifest_path)) }));
}

export async function nodeRuntime() {
  const version = process.version.slice(1);
  const bin = dirname(realpathSync(process.execPath));
  const local = [join(bin, '..', 'LICENSE'), join(bin, '..', 'share', 'doc', 'node', 'LICENSE')].find((p) => existsSync(p));
  let text = local ? readFileSync(local, 'utf8').trim() : '';
  if (!text) {
    const res = await fetch(`https://raw.githubusercontent.com/nodejs/node/v${version}/LICENSE`).catch(() => null);
    if (res?.ok) text = (await res.text()).trim();
  }
  return { name: 'Node.js', version, license: 'MIT', texts: text ? [text] : [] };
}

export function render(packages) {
  const groups = new Map();
  const bare = [];
  for (const p of packages) {
    if (p.texts.length === 0) bare.push(p);
    for (const text of p.texts) {
      const key = createHash('sha256').update(text).digest('hex');
      if (!groups.has(key)) groups.set(key, { text, names: new Set() });
      groups.get(key).names.add(`${p.name} ${p.version} (${p.license})`);
    }
  }
  const rule = '='.repeat(78);
  const sections = [...groups.values()]
    .map((g) => ({ names: [...g.names].sort(), text: g.text }))
    .sort((a, b) => a.names[0].localeCompare(b.names[0]))
    .map((g) => `${rule}\n${g.names.join('\n')}\n${rule}\n\n${g.text}\n`);
  const rest = bare.length
    ? `${rule}\nPackages that ship no license file, under the license they declare\n${rule}\n\n${bare
        .map((p) => `${p.name} ${p.version}: ${p.license}`)
        .sort()
        .join('\n')}\n`
    : '';
  return `Third-party licenses\n\nGameplan includes the software below. Each block lists the packages that share one license text.\n\n${sections.join('\n')}${rest ? `\n${rest}` : ''}`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = process.argv[2] ?? join(root, 'dist', 'ui', 'THIRD-PARTY-LICENSES.txt');
  const node = await nodeRuntime();
  const release = ['beta', 'stable'].includes(process.env.GAMEPLAN_CHANNEL ?? '');
  if (node.texts.length === 0 && release) throw new Error('the Node.js license text is missing: a release cannot ship without it');
  const packages = [node, ...npmPackages(), ...rustCrates()];
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, render(packages));
  console.log(`third-party licenses: ${packages.length} packages, ${out}`);
}
