import { describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.js';
import { setup, YOU } from './helpers.js';

function world() {
  const s = setup('2026-11-29T09:00:00Z');
  s.store.createProject(YOU, { name: 'X', slug: 'x', firstMilestone: { name: 'M', start: '2026-11-01', due: '2027-06-30' } });
  const ms = (s.db.prepare('SELECT id FROM milestones').get() as { id: string }).id;
  const task = s.store.createTask(YOU, ms, { title: 'T' });
  const att = s.store.attach(YOU, task.id, { role: 'context', url: 'https://example.com/docs/spec' });
  const app = createApp({ store: s.store, db: s.db, clock: s.clock });
  const http = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as any };
  };
  return { ...s, task, att, http };
}

describe('edit an attachment', () => {
  it('PATCH title only', async () => {
    const w = world();
    const r = await w.http('PATCH', `/api/attachments/${w.att.id}`, { title: 'The spec' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ title: 'The spec', url: 'https://example.com/docs/spec', kind: 'link' });
  });

  it('PATCH url re-infers kind and ref', async () => {
    const w = world();
    const r = await w.http('PATCH', `/api/attachments/${w.att.id}`, { url: 'https://github.com/o/r/pull/7' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ kind: 'pr', ref: '#7', url: 'https://github.com/o/r/pull/7', title: '#7' });
  });

  it('a title the user wrote survives a url change', async () => {
    const w = world();
    await w.http('PATCH', `/api/attachments/${w.att.id}`, { title: 'The spec' });
    const r = await w.http('PATCH', `/api/attachments/${w.att.id}`, { url: 'https://github.com/o/r/pull/7' });
    expect(r.body.title).toBe('The spec');
  });

  it('refuses a url the task already has', async () => {
    const w = world();
    w.store.attach(YOU, w.task.id, { role: 'context', url: 'https://example.com/other' });
    const r = await w.http('PATCH', `/api/attachments/${w.att.id}`, { url: 'https://example.com/other' });
    expect(r.status).toBe(409);
  });

  it('revert restores the old url, kind and title', async () => {
    const w = await world();
    await w.http('PATCH', `/api/attachments/${w.att.id}`, { url: 'https://github.com/o/r/pull/7' });
    const ev = w.db.prepare("SELECT id FROM events WHERE entity = 'attachment' AND kind = 'updated'").get() as { id: string };
    expect((await w.http('POST', `/api/events/${ev.id}/revert`)).status).toBe(200);
    expect(w.store.attachment(w.att.id)).toMatchObject({ url: 'https://example.com/docs/spec', kind: 'link', ref: null, title: w.att.title });
  });

  it('is refused on an archived project', async () => {
    const w = world();
    w.store.archive(YOU, 'project', w.store.project('x').id);
    const r = await w.http('PATCH', `/api/attachments/${w.att.id}`, { title: 'n' });
    expect(r.status).toBe(409);
  });
});
