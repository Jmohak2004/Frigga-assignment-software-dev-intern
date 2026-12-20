import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { testApp, useDatabase } from './helpers.js';

useDatabase();
const app = testApp();

describe('API basics', () => {
  it('reports database health', async () => {
    await request(app).get('/api/health').expect(200, { database: 'up' });
  });

  it('answers unknown API routes with JSON', async () => {
    const res = await request(app).get('/api/nope').expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('answers malformed JSON with a 400', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .type('json')
      .send('{"email":')
      .expect(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  it('answers oversized bodies with a 413', async () => {
    await request(app)
      .post('/api/auth/login')
      .send({ email: 'a'.repeat(30_000) })
      .expect(413);
  });
});

describe('serving the client', () => {
  const clientDir = mkdtempSync(join(tmpdir(), 'lapse-client-'));
  mkdirSync(join(clientDir, 'assets'));
  writeFileSync(join(clientDir, 'index.html'), '<title>Lapse</title>');
  writeFileSync(join(clientDir, 'assets/app-abc.js'), 'run()');
  afterAll(() => rmSync(clientDir, { recursive: true }));
  const site = testApp({ clientDir });

  it('answers page addresses with the app, so a deep link survives a refresh', async () => {
    const res = await request(site).get('/items/123/edit').expect(200);
    expect(res.text).toContain('<title>Lapse</title>');
  });

  it('caches hashed assets, and does not pass off the page as a missing one', async () => {
    const res = await request(site).get('/assets/app-abc.js').expect(200);
    expect(res.headers['cache-control']).toContain('immutable');
    await request(site).get('/assets/app-old.js').expect(404);
  });
});

describe('errorHandler', () => {
  const handle = (err) => {
    const res = {
      status(code) {
        this.code = code;
        return this;
      },
      json(body) {
        this.body = body;
      },
    };
    errorHandler(err, {}, res, () => {});
    return res;
  };

  it('hides the details of unexpected errors', () => {
    const res = handle(new Error('password for db is hunter2'));
    expect(res.code).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('hunter2');
  });

  it('reports a lost database as 503', () => {
    expect(handle(new mongoose.mongo.MongoNetworkError('gone')).code).toBe(503);
  });
});

describe('loadConfig', () => {
  const valid = { MONGODB_URI: 'mongodb://localhost/lapse', JWT_SECRET: 'x'.repeat(32) };

  it('applies defaults', () => {
    expect(loadConfig(valid)).toMatchObject({ port: 4000, sessionDays: 7, cookieSecure: false });
  });

  it('names every invalid variable', () => {
    expect(() => loadConfig({ JWT_SECRET: 'short' })).toThrow(/MONGODB_URI[\s\S]*JWT_SECRET/);
  });
});
