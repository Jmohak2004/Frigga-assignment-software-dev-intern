import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { addDays, toIsoDate, today } from '../src/lib/dates.js';
import { Item } from '../src/items/item.model.js';
import { signedInAgent, testApp, useDatabase } from './helpers.js';

useDatabase();
const app = testApp();
let agent;

const inDays = (days) => toIsoDate(addDays(today(), days));
const fields = (overrides = {}) => ({
  name: 'api.example.com TLS',
  type: 'certificate',
  environment: 'production',
  hostname: 'api.example.com',
  owner: 'Platform',
  notes: 'Issued by Let’s Encrypt',
  expiresOn: inDays(90),
  noticeDays: 30,
  ...overrides,
});
const create = async (overrides) =>
  (await agent.post('/api/items').send(fields(overrides)).expect(201)).body.item;

beforeEach(async () => {
  agent = await signedInAgent(app);
});

describe('creating and reading', () => {
  it('stores the item and derives its renewal date, days left and status', async () => {
    const item = await create();
    expect(item).toMatchObject({
      ...fields(),
      renewBy: inDays(60),
      daysLeft: 90,
      status: 'ok',
      version: 0,
      renewals: [],
    });
    const res = await agent.get(`/api/items/${item.id}`).expect(200);
    expect(res.body.item).toEqual(item);

    const stored = await Item.findById(item.id);
    expect(stored.expiresOn.toISOString()).toBe(`${inDays(90)}T00:00:00.000Z`);
  });

  it.each([
    ['name', { name: '   ' }],
    ['type', { type: 'spaceship' }],
    ['environment', { environment: undefined }],
    ['expiresOn', { expiresOn: '2027-02-30' }],
    ['expiresOn', { expiresOn: '' }],
    ['noticeDays', { noticeDays: -1 }],
    ['noticeDays', { noticeDays: 2.5 }],
    ['hostname', { hostname: 'https://example.com/path' }],
    ['hostname', { hostname: '127.0.0.1' }],
  ])('rejects an invalid %s: %j', async (field, overrides) => {
    const res = await agent.post('/api/items').send(fields(overrides)).expect(400);
    expect(Object.keys(res.body.error.fields)).toEqual([field]);
    expect(await Item.countDocuments()).toBe(0);
  });

  it('ignores fields the client must not set', async () => {
    const item = await create({ userId: '65f000000000000000000000', renewals: [{ note: 'fake' }] });
    expect(item.renewals).toEqual([]);
    await agent.get(`/api/items/${item.id}`).expect(200);
  });

  it('returns 404 for unknown and malformed ids', async () => {
    await agent.get('/api/items/65f000000000000000000000').expect(404);
    await agent.get('/api/items/not-an-id').expect(404);
  });
});

describe('listing', () => {
  beforeEach(async () => {
    await create({ name: 'Expired key', type: 'secret', hostname: '', expiresOn: inDays(-3) });
    await create({ name: 'due cert', expiresOn: inDays(10) });
    await create({ name: 'Healthy cert', expiresOn: inDays(200), environment: 'staging' });
  });
  const list = async (query) => (await agent.get('/api/items').query(query).expect(200)).body;
  const names = (body) => body.items.map((item) => item.name);

  it('puts the soonest expiry first and counts each status', async () => {
    const body = await list({});
    expect(names(body)).toEqual(['Expired key', 'due cert', 'Healthy cert']);
    expect(body.counts).toEqual({ all: 3, expired: 1, due: 1, ok: 1 });
    expect(body.items[0]).not.toHaveProperty('renewals');
  });

  it('filters by status while the counts still cover every status', async () => {
    const body = await list({ status: 'due', type: 'certificate' });
    expect(names(body)).toEqual(['due cert']);
    expect(body.counts).toEqual({ all: 2, expired: 0, due: 1, ok: 1 });
  });

  it('sorts names without regard to case', async () => {
    expect(names(await list({ sort: 'name' }))).toEqual([
      'due cert',
      'Expired key',
      'Healthy cert',
    ]);
  });

  it('searches literally, not as a pattern', async () => {
    expect(names(await list({ q: 'CERT' }))).toEqual(['due cert', 'Healthy cert']);
    expect(names(await list({ q: '.*' }))).toEqual([]);
  });

  it('pages through results', async () => {
    const second = await list({ page: 2, pageSize: 2 });
    expect(names(second)).toEqual(['Healthy cert']);
    expect(second).toMatchObject({ page: 2, pageCount: 2 });
    expect(await list({ q: 'nothing' })).toMatchObject({ items: [], pageCount: 1 });
  });

  it('treats blank filters as absent and rejects unknown ones', async () => {
    expect((await list({ status: '', type: '' })).items).toHaveLength(3);
    await agent.get('/api/items').query({ status: 'broken' }).expect(400);
    await agent.get('/api/items').query({ page: 0 }).expect(400);
  });
});

describe('editing', () => {
  it('replaces the fields and recalculates the renewal date', async () => {
    const item = await create();
    const res = await agent
      .put(`/api/items/${item.id}`)
      .send({ ...fields({ name: 'Renamed', noticeDays: 90 }), version: 0 })
      .expect(200);
    expect(res.body.item).toMatchObject({ name: 'Renamed', renewBy: inDays(0), status: 'due' });
    expect(res.body.item.version).toBe(1);
  });

  it('refuses a stale edit instead of overwriting newer data', async () => {
    const { id } = await create();
    const edit = (name) => agent.put(`/api/items/${id}`).send({ ...fields({ name }), version: 0 });
    await edit('First').expect(200);
    await edit('Second').expect(409);
    expect((await Item.findById(id)).name).toBe('First');
  });
});

describe('renewing', () => {
  const renew = (id, body) => agent.post(`/api/items/${id}/renewals`).send(body);

  it('moves the expiry forward and records the history, newest first', async () => {
    const { id } = await create({ expiresOn: inDays(5) });
    await renew(id, { version: 0, newExpiresOn: inDays(90), note: 'First' }).expect(201);
    const res = await renew(id, { version: 1, newExpiresOn: inDays(180) }).expect(201);

    expect(res.body.item).toMatchObject({
      expiresOn: inDays(180),
      renewBy: inDays(150),
      status: 'ok',
      renewals: [
        { previousExpiresOn: inDays(90), newExpiresOn: inDays(180), note: '' },
        { previousExpiresOn: inDays(5), newExpiresOn: inDays(90), note: 'First' },
      ],
    });
  });

  it('rejects dates that are not an extension into the future', async () => {
    const current = await create({ expiresOn: inDays(50) });
    await renew(current.id, { version: 0, newExpiresOn: inDays(50) }).expect(400);

    const lapsed = await create({ expiresOn: inDays(-50) });
    const res = await renew(lapsed.id, { version: 0, newExpiresOn: inDays(-10) }).expect(400);
    expect(res.body.error.fields).toHaveProperty('newExpiresOn');
  });

  it('records a double-submitted renewal only once', async () => {
    const { id } = await create({ expiresOn: inDays(5) });
    const responses = await Promise.all(
      [1, 2, 3].map(() => renew(id, { version: 0, newExpiresOn: inDays(90) })),
    );
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect((await Item.findById(id)).renewals).toHaveLength(1);
  });

  it('requires a version', async () => {
    const { id } = await create();
    await renew(id, { newExpiresOn: inDays(400) }).expect(400);
  });
});

describe('deleting', () => {
  it('removes the item once', async () => {
    const { id } = await create();
    await agent.delete(`/api/items/${id}`).expect(204);
    await agent.delete(`/api/items/${id}`).expect(404);
  });
});

describe('access', () => {
  it('requires a session', async () => {
    await request(app).get('/api/items').expect(401);
    await request(app).post('/api/items').send(fields()).expect(401);
  });

  it('hides items that belong to someone else', async () => {
    const { id } = await create();
    const stranger = await signedInAgent(app, 'ben@example.com');
    const path = `/api/items/${id}`;

    await stranger.get(path).expect(404);
    await stranger
      .put(path)
      .send({ ...fields(), version: 0 })
      .expect(404);
    await stranger
      .post(`${path}/renewals`)
      .send({ version: 0, newExpiresOn: inDays(400) })
      .expect(404);
    await stranger.delete(path).expect(404);
    expect((await stranger.get('/api/items').expect(200)).body.counts.all).toBe(0);
    await agent.get(path).expect(200);
  });
});
