import { describe, expect, it } from 'vitest';
import { bootLifecycle, createBoot } from '../src/server/boot.js';

describe('engine boot', () => {
  it('starts background work only once the port is bound, and stops it in reverse', () => {
    const log: string[] = [];
    const boot = createBoot(() => {
      log.push('start');
      return [() => log.push('stop a'), () => log.push('stop b')];
    });
    expect(boot.state()).toBe('binding');
    expect(log).toEqual([]);
    expect(boot.fire('bound')).toBe(true);
    expect(boot.fire('bound')).toBe(false);
    expect(boot.fire('signal')).toBe(true);
    expect(boot.fire('signal')).toBe(false);
    expect(log).toEqual(['start', 'stop b', 'stop a']);
  });

  it('an engine that could not bind never starts background work', () => {
    let started = 0;
    const boot = createBoot(() => (started++, []));
    expect(boot.fire('bind_failed')).toBe(true);
    expect(boot.fire('bound')).toBe(false);
    expect(started).toBe(0);
    expect(bootLifecycle.allowed('failed')).toEqual([]);
  });
});
