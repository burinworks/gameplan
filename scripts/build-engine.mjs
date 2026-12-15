import { execFileSync } from 'node:child_process';
import { copyFileSync, chmodSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';

const root = new URL('..', import.meta.url).pathname;
const run = (cmd, args) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit' });
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const triple = 'aarch64-apple-darwin';
const out = join(root, 'src-tauri', 'binaries', `gameplan-engine-${triple}`);

if (process.platform !== 'darwin' || process.arch !== 'arm64') throw new Error('engine:build makes an Apple silicon macOS binary; run it on one');

run('npm', ['run', 'build']);
run(process.execPath, ['scripts/third-party-licenses.mjs']);

const migrations = Object.fromEntries(
  readdirSync(join(root, 'migrations'))
    .filter((f) => f.endsWith('.sql'))
    .map((f) => [f, readFileSync(join(root, 'migrations', f), 'utf8')]),
);
mkdirSync(join(root, 'dist', 'engine'), { recursive: true });
await build({
  entryPoints: [join(root, 'src', 'server', 'main.ts')],
  outfile: join(root, 'dist', 'engine', 'engine.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node24',
  external: ['node:*'],
  define: {
    __GAMEPLAN_VERSION__: JSON.stringify(process.env.GAMEPLAN_VERSION || pkg.version),
    __GAMEPLAN_MIGRATIONS__: JSON.stringify(migrations),
    'import.meta.url': '"file:///gameplan-engine"',
  },
  logLevel: 'warning',
});

run(process.execPath, ['--experimental-sea-config', 'sea-config.json']);

mkdirSync(join(root, 'src-tauri', 'binaries'), { recursive: true });
const archs = execFileSync('lipo', ['-archs', process.execPath], { encoding: 'utf8' }).trim().split(/\s+/);
if (archs.length > 1) run('lipo', [process.execPath, '-thin', 'arm64', '-output', out]);
else copyFileSync(process.execPath, out);
chmodSync(out, 0o755);
run('codesign', ['--remove-signature', out]);
run('npx', ['postject', out, 'NODE_SEA_BLOB', 'dist/engine/sea-prep.blob', '--sentinel-fuse', 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2', '--macho-segment-name', 'NODE_SEA']);
run('codesign', ['--sign', '-', out]);
console.log(`engine binary: ${out}`);
