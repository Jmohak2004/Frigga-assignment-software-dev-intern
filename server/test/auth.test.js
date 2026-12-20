import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { User } from '../src/auth/user.model.js';
import { config, signedInAgent, testApp, useDatabase } from './helpers.js';

useDatabase();
const app = testApp();
const account = { name: 'Asha', email: 'asha@example.com', password: 'correct horse battery' };

describe('registration', () => {
  it('creates the account, signs the user in and never exposes the password', async () => {
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/register').send(account).expect(201);

    expect(res.body).toEqual({
      user: { id: expect.any(String), name: 'Asha', email: 'asha@example.com' },
    });
    expect(res.headers['set-cookie'][0]).toMatch(/HttpOnly; SameSite=Lax/);
    await agent.get('/api/auth/me').expect(200, res.body);

    const stored = await User.findOne().select('+passwordHash');
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$12\$/);
  });

  it('treats emails as case-insensitive when rejecting duplicates', async () => {
    await request(app).post('/api/auth/register').send(account).expect(201);
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...account, email: ' ASHA@Example.com ' })
      .expect(409);
    expect(res.body.error.fields).toHaveProperty('email');
  });

  it('lets only one of two simultaneous sign-ups through', async () => {
    const attempts = await Promise.all(
      [1, 2].map(() => request(app).post('/api/auth/register').send(account)),
    );
    expect(attempts.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('reports every invalid field', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: ' ', email: 'nope', password: 'short' })
      .expect(400);
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['email', 'name', 'password']);
  });

  it('rejects passwords longer than bcrypt can hash', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ ...account, password: 'é'.repeat(37) })
      .expect(400);
  });
});

describe('signing in', () => {
  it('gives the same answer for a wrong password and an unknown email', async () => {
    await request(app).post('/api/auth/register').send(account).expect(201);
    const wrong = await request(app)
      .post('/api/auth/login')
      .send({ ...account, password: 'incorrect horse' })
      .expect(401);
    const unknown = await request(app)
      .post('/api/auth/login')
      .send({ ...account, email: 'nobody@example.com' })
      .expect(401);
    expect(unknown.body).toEqual(wrong.body);
  });

  it('refuses query operators in place of strings', async () => {
    await request(app).post('/api/auth/register').send(account).expect(201);
    await request(app)
      .post('/api/auth/login')
      .send({ email: { $gt: '' }, password: { $gt: '' } })
      .expect(400);
  });

  it('signs in, then out', async () => {
    await request(app).post('/api/auth/register').send(account).expect(201);
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send(account).expect(200);
    await agent.get('/api/auth/me').expect(200);
    await agent.post('/api/auth/logout').expect(204);
    await agent.get('/api/auth/me').expect(401);
  });

  it('limits repeated attempts', async () => {
    const limited = testApp({ limits: { authPerQuarterHour: 2 } });
    const attempt = () => request(limited).post('/api/auth/login').send(account);
    await attempt().expect(401);
    await attempt().expect(401);
    const res = await attempt().expect(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });
});

describe('sessions', () => {
  const me = (token) => request(app).get('/api/auth/me').set('Cookie', `lapse_session=${token}`);

  it('rejects missing, forged, unsigned and expired tokens', async () => {
    await signedInAgent(app);
    const { id } = await User.findOne();

    await request(app).get('/api/auth/me').expect(401);
    await me(jwt.sign({ sub: id }, 'another-secret-also-32-characters-long')).expect(401);
    await me(jwt.sign({ sub: id }, null, { algorithm: 'none' })).expect(401);
    await me(jwt.sign({ sub: id }, config.jwtSecret, { expiresIn: -1 })).expect(401);
  });

  it('rejects a valid token whose account is gone', async () => {
    const agent = await signedInAgent(app);
    await User.deleteMany({});
    await agent.get('/api/auth/me').expect(401);
  });
});
