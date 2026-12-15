import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

const scripts = join(import.meta.dirname, '..', 'scripts');
let repo = '';

const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
const nextVersion = (kind: string) => execFileSync('bash', [join(scripts, 'next-version.sh'), kind], { cwd: repo, encoding: 'utf8' }).trim();
const buildNumber = (ref = 'test') => execFileSync('bash', [join(scripts, 'build-number.sh')], { cwd: repo, encoding: 'utf8', env: { ...process.env, TEST_REF: ref } }).trim();

let n = 0;
function commit(msg = `c${++n}`) {
  writeFileSync(join(repo, 'file.txt'), `${msg}\n`);
  git('add', '-A');
  git('commit', '-qm', msg);
}

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'gp-release-'));
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  git('config', 'commit.gpgsign', 'false');
  git('config', 'tag.gpgsign', 'false');
  writeFileSync(join(repo, 'VERSION'), '0.1.0\n');
  commit('start');
});

describe('next-version.sh', () => {
  it('first stable takes VERSION exactly', () => {
    expect(nextVersion('stable')).toBe('v0.1.0');
  });

  it('first beta is one patch above VERSION', () => {
    expect(nextVersion('beta')).toBe('v0.1.1');
  });

  it('beta bumps the last number of the newest tag of any kind', () => {
    git('tag', 'v0.1.0');
    commit();
    expect(nextVersion('beta')).toBe('v0.1.1');
    git('tag', 'v0.1.1');
    commit();
    expect(nextVersion('beta')).toBe('v0.1.2');
  });

  it('stable bumps the middle number and ends in .0', () => {
    git('tag', 'v0.1.0');
    commit();
    git('tag', 'v0.1.3');
    commit();
    expect(nextVersion('stable')).toBe('v0.2.0');
  });

  it('a stable promoted from a tagged beta still releases', () => {
    git('tag', 'v0.1.0');
    commit();
    git('tag', 'v0.1.1');
    expect(nextVersion('stable')).toBe('v0.2.0');
  });

  it('prints nothing when nothing changed since the last tag of the channel', () => {
    git('tag', 'v0.1.0');
    expect(nextVersion('stable')).toBe('');
    commit();
    git('tag', 'v0.1.1');
    expect(nextVersion('beta')).toBe('');
  });

  it('prints nothing when only the site or the workflows changed', () => {
    git('tag', 'v0.1.0');
    mkdirSync(join(repo, 'site'));
    mkdirSync(join(repo, '.github', 'workflows'), { recursive: true });
    writeFileSync(join(repo, 'site', 'index.html'), '<p>site</p>\n');
    writeFileSync(join(repo, '.github', 'workflows', 'pages.yml'), 'name: Pages\n');
    git('add', '-A');
    git('commit', '-qm', 'site');
    expect(nextVersion('stable')).toBe('');
    expect(nextVersion('beta')).toBe('');
    commit();
    expect(nextVersion('stable')).toBe('v0.2.0');
  });

  it('VERSION above every tag sets the next stable', () => {
    git('tag', 'v0.4.2');
    writeFileSync(join(repo, 'VERSION'), '1.0.0\n');
    commit();
    expect(nextVersion('stable')).toBe('v1.0.0');
    expect(nextVersion('beta')).toBe('v0.4.3');
  });

  it('ignores hyphen tags', () => {
    git('tag', 'v0.1.0');
    commit();
    git('tag', 'v9.0.0-rc.1');
    expect(nextVersion('beta')).toBe('v0.1.1');
  });

  it('a hotfix bumps the last number of the newest stable', () => {
    git('tag', 'v0.2.0');
    commit();
    expect(nextVersion('hotfix')).toBe('v0.2.1');
  });

  it('a hotfix steps over betas already in the same series', () => {
    git('tag', 'v0.2.0');
    commit();
    git('tag', 'v0.2.1');
    commit();
    expect(nextVersion('hotfix')).toBe('v0.2.2');
  });

  it('after a hotfix, the next beta and stable still go up', () => {
    git('tag', 'v0.2.0');
    commit();
    git('tag', 'v0.2.1');
    commit();
    expect(nextVersion('beta')).toBe('v0.2.2');
    expect(nextVersion('stable')).toBe('v0.3.0');
  });

  it('a hotfix needs a stable release to fix', () => {
    expect(() => nextVersion('hotfix')).toThrow();
  });

  it('rejects an unknown channel', () => {
    expect(() => nextVersion('nightly')).toThrow();
  });
});

describe('build-number.sh', () => {
  it('counts the first-parent history of test', () => {
    git('checkout', '-qb', 'test');
    commit();
    commit();
    expect(buildNumber()).toBe('3');
  });

  it('a merge into test adds one, however many commits it brings', () => {
    git('checkout', '-qb', 'test');
    git('checkout', '-qb', 'feature');
    commit();
    commit();
    commit();
    git('checkout', '-q', 'test');
    git('merge', '-q', '--no-ff', '-m', 'merge', 'feature');
    expect(buildNumber()).toBe('2');
  });

  it('a promotion to beta keeps the number of the test build it came from', () => {
    git('checkout', '-qb', 'test');
    commit();
    git('checkout', '-qb', 'beta', 'main');
    git('merge', '-q', '--no-ff', '-m', 'promote', 'test');
    git('checkout', '-q', 'test');
    commit();
    git('checkout', '-q', 'beta');
    expect(buildNumber()).toBe('2');
  });

  it('without a test branch counts HEAD', () => {
    commit();
    expect(buildNumber('nope')).toBe('2');
  });
});
