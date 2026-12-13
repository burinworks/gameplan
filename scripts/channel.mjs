import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const FEED_BASE = 'https://burinworks.github.io/gameplan';
const AUTHOR = 'Alexander Ikonnikov';

const IDENTITIES = {
  local: { name: 'Gameplan Dev', identifier: 'dev.gameplan.app.dev', binary: 'gameplan-dev' },
  test: { name: 'Gameplan Test', identifier: 'dev.gameplan.app.test', binary: 'gameplan-test' },
  stable: { name: 'Gameplan', identifier: 'dev.gameplan.app', binary: 'gameplan' },
};
const FAMILY = { local: 'local', pr: 'test', test: 'test', beta: 'stable', stable: 'stable' };

export function identity(channel) {
  const family = FAMILY[channel];
  if (!family) throw new Error(`unknown channel "${channel}": use local, pr, test, beta or stable`);
  return { ...IDENTITIES[family] };
}

export const isRelease = (channel) => channel === 'beta' || channel === 'stable';

export function channelConfig({ channel, version, build, pubkey = '' }) {
  const id = identity(channel);
  const updates = isRelease(channel) && pubkey.trim() !== '';
  return {
    productName: id.name,
    mainBinaryName: id.binary,
    identifier: id.identifier,
    version,
    bundle: {
      copyright: `© ${new Date().getFullYear()} ${AUTHOR}. MIT License.`,
      createUpdaterArtifacts: updates,
      macOS: { bundleVersion: String(build) },
    },
    plugins: updates ? { updater: { pubkey: pubkey.trim(), endpoints: [`${FEED_BASE}/stable.json`] } } : {},
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [out] = process.argv.slice(2);
  const env = process.env;
  const config = channelConfig({ channel: env.GAMEPLAN_CHANNEL ?? 'local', version: env.GAMEPLAN_VERSION, build: env.GAMEPLAN_BUILD, pubkey: env.GAMEPLAN_UPDATER_PUBKEY ?? '' });
  writeFileSync(out, `${JSON.stringify(config, null, 2)}\n`);
  console.log(`${config.productName} ${config.version} (build ${config.bundle.macOS.bundleVersion})${config.plugins.updater ? ', updates on' : ''}`);
}
