import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const REPO = 'burinworks/gameplan';
const PLATFORM = 'darwin-aarch64';

export function feedEntry({ version, signature, date, notes }) {
  return {
    version,
    notes,
    pub_date: date,
    platforms: { [PLATFORM]: { signature, url: `https://github.com/${REPO}/releases/download/v${version}/Gameplan.app.tar.gz` } },
  };
}

const parts = (v) => v.split('.').map(Number);
export function newer(a, b) {
  if (!b) return true;
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

export function nextFeeds(current, kind, entry) {
  const pick = (old) => (newer(entry.version, old?.version) ? entry : old);
  return {
    stable: kind === 'stable' ? pick(current.stable) : current.stable,
    beta: pick(current.beta),
  };
}

const readFeed = (path) => {
  try {
    const v = JSON.parse(readFileSync(path, 'utf8'));
    return v && v.version ? v : null;
  } catch {
    return null;
  }
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [dir, kind, version, sigFile, notesFile] = process.argv.slice(2);
  const entry = feedEntry({
    version,
    signature: readFileSync(sigFile, 'utf8').trim(),
    date: new Date().toISOString(),
    notes: notesFile ? readFileSync(notesFile, 'utf8').trim() : '',
  });
  const feeds = nextFeeds({ stable: readFeed(`${dir}/stable.json`), beta: readFeed(`${dir}/beta.json`) }, kind, entry);
  for (const name of ['stable', 'beta']) if (feeds[name]) writeFileSync(`${dir}/${name}.json`, `${JSON.stringify(feeds[name], null, 2)}\n`);
  console.log(`feeds: stable ${feeds.stable?.version ?? '—'}, beta ${feeds.beta?.version ?? '—'}`);
}
