import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, inject } from 'vitest';
import { createApp } from '../src/app.js';
import { User } from '../src/auth/user.model.js';

export const config = {
  jwtSecret: 'test-secret-that-is-at-least-32-characters',
  sessionDays: 7,
  cookieSecure: false,
  trustProxy: 0,
};

const NO_LIMITS = { authPerQuarterHour: 10_000, lookupsPerQuarterHour: 10_000 };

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

/**
 * Returns a client signed in as a new user. It writes the user and session directly, because
 * hashing a password for every test is slow by design. auth.test.js covers the real sign-in.
 */
export async function signedInAgent(app, email = 'asha@example.com') {
  const user = await User.create({ name: 'Asha', email, passwordHash: 'unused' });
  const token = jwt.sign({}, config.jwtSecret, { subject: user.id });
  return request.agent(app).set('Cookie', `lapse_session=${token}`);
}
