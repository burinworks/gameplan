import { describe, expect, it } from 'vitest';
import { channelConfig, identity } from '../scripts/channel.mjs';
import { feedEntry, nextFeeds } from '../scripts/update-feed.mjs';

describe('channel identity', () => {
  it('local builds are Gameplan Dev', () => {
    expect(identity('local')).toEqual({ name: 'Gameplan Dev', identifier: 'dev.gameplan.app.dev', binary: 'gameplan-dev' });
  });

  it('pr and test builds are Gameplan Test', () => {
    expect(identity('pr')).toEqual(identity('test'));
    expect(identity('test').identifier).toBe('dev.gameplan.app.test');
  });

  it('beta and stable share the real app so a beta updates in place', () => {
    expect(identity('beta')).toEqual(identity('stable'));
    expect(identity('stable')).toEqual({ name: 'Gameplan', identifier: 'dev.gameplan.app', binary: 'gameplan' });
  });

  it('rejects an unknown channel', () => {
    expect(() => identity('nightly')).toThrow(/channel/);
  });
});

describe('channelConfig', () => {
  it('names the bundle, version and build', () => {
    const c = channelConfig({ channel: 'test', version: '0.4.6', build: '214' });
    expect(c.productName).toBe('Gameplan Test');
    expect(c.mainBinaryName).toBe('gameplan-test');
    expect(c.identifier).toBe('dev.gameplan.app.test');
    expect(c.version).toBe('0.4.6');
    expect(c.bundle.macOS.bundleVersion).toBe('214');
    expect(c.bundle.copyright).toMatch(/^© 20\d\d Alexander Ikonnikov/);
  });

  it('only release builds carry the updater and its artifacts', () => {
    const test = channelConfig({ channel: 'test', version: '0.4.6', build: '214', pubkey: 'KEY' });
    expect(test.bundle.createUpdaterArtifacts).toBe(false);
    expect(test.plugins).toEqual({});
    const beta = channelConfig({ channel: 'beta', version: '0.4.7', build: '215', pubkey: 'KEY' });
    expect(beta.bundle.createUpdaterArtifacts).toBe(true);
    expect(beta.plugins.updater?.pubkey).toBe('KEY');
    expect(beta.plugins.updater?.endpoints).toEqual(['https://burinworks.github.io/gameplan/stable.json']);
  });

  it('a release build without a public key ships no updater', () => {
    const c = channelConfig({ channel: 'stable', version: '0.5.0', build: '215', pubkey: '' });
    expect(c.bundle.createUpdaterArtifacts).toBe(false);
    expect(c.plugins).toEqual({});
  });
});

describe('update feeds', () => {
  const entry = (version: string) =>
    feedEntry({ version, signature: `sig-${version}`, date: '2026-12-13T10:00:00Z', notes: `notes ${version}` });

  it('points at the tarball of the GitHub release', () => {
    expect(entry('0.4.7').platforms['darwin-aarch64']).toEqual({
      signature: 'sig-0.4.7',
      url: 'https://github.com/burinworks/gameplan/releases/download/v0.4.7/Gameplan.app.tar.gz',
    });
  });

  it('a beta release only moves the beta feed', () => {
    const feeds = nextFeeds({ stable: entry('0.4.0'), beta: entry('0.4.0') }, 'beta', entry('0.4.1'));
    expect(feeds.stable?.version).toBe('0.4.0');
    expect(feeds.beta?.version).toBe('0.4.1');
  });

  it('a stable release moves both feeds, so beta testers get it too', () => {
    const feeds = nextFeeds({ stable: entry('0.4.0'), beta: entry('0.4.3') }, 'stable', entry('0.5.0'));
    expect(feeds.stable?.version).toBe('0.5.0');
    expect(feeds.beta?.version).toBe('0.5.0');
  });

  it('never moves a feed backwards', () => {
    const feeds = nextFeeds({ stable: entry('0.5.0'), beta: entry('0.5.2') }, 'stable', entry('0.5.0'));
    expect(feeds.beta?.version).toBe('0.5.2');
  });
});
