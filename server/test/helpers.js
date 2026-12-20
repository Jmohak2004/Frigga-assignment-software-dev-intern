import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, inject } from 'vitest';
import { createApp } from '../src/app.js';

export const config = {
  jwtSecret: 'test-secret-that-is-at-least-32-characters',
  sessionDays: 7,
  cookieSecure: false,
  trustProxy: 0,
};

const NO_LIMITS = { authPerQuarterHour: 10_000 };

export function testApp(overrides = {}) {
  return createApp({ config, limits: NO_LIMITS, requestLog: false, ...overrides });
}

/** Connects this test file to a database of its own and empties it between tests. */
export function useDatabase() {
  beforeAll(async () => {
    await mongoose.connect(inject('mongoUri'), { dbName: `test-${randomUUID()}` });
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  });
  afterEach(async () => {
    await Promise.all(Object.values(mongoose.models).map((model) => model.deleteMany({})));
  });
  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
}

/** Returns a client that keeps the cookies of a newly registered user. */
export async function signedInAgent(app, email = 'asha@example.com') {
  const agent = request.agent(app);
  await agent
    .post('/api/auth/register')
    .send({ name: 'Asha', email, password: 'correct horse battery' })
    .expect(201);
  return agent;
}
