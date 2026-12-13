import { describe, expect, it } from 'vitest';
import { getSettings, seedDefaultPort } from '../src/domain/settings.js';
import { setup, YOU } from './helpers.js';

describe('channel defaults', () => {
  it('a fresh database takes the channel port', () => {
    const { db } = setup();
    seedDefaultPort(db, '4748');
    expect(getSettings(db).port).toBe(4748);
  });

  it('a port the user chose is kept', () => {
    const { db, store } = setup();
    store.setSettings(YOU, { port: 5000 });
    seedDefaultPort(db, '4748');
    expect(getSettings(db).port).toBe(5000);
  });

  it('no channel port or a broken one changes nothing', () => {
    const { db } = setup();
    seedDefaultPort(db, undefined);
    seedDefaultPort(db, 'abc');
    seedDefaultPort(db, '80');
    expect(getSettings(db).port).toBe(4747);
  });

  it('updates install on their own and the beta is opt-in', () => {
    const { db } = setup();
    expect(getSettings(db)).toMatchObject({ auto_install_updates: true, beta_updates: false });
  });

  it('update settings take booleans only', () => {
    const { store, db } = setup();
    store.setSettings(YOU, { beta_updates: true, auto_install_updates: false });
    expect(getSettings(db)).toMatchObject({ auto_install_updates: false, beta_updates: true });
    expect(() => store.setSettings(YOU, { beta_updates: 'yes' as unknown as boolean })).toThrow();
  });
});
