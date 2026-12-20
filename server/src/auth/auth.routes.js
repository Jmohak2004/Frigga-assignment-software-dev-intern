import { Router } from 'express';
import { validate } from '../lib/validate.js';
import { loginSchema, registerSchema } from './auth.schemas.js';
import { registerUser, verifyCredentials } from './auth.service.js';

export function authRoutes({ sessions, limiter }) {
  const router = Router();

  router.post('/register', limiter, async (req, res) => {
    const user = await registerUser(validate(registerSchema, req.body));
    sessions.start(res, user);
    res.status(201).json({ user: user.toPublic() });
  });

  router.post('/login', limiter, async (req, res) => {
    const user = await verifyCredentials(validate(loginSchema, req.body));
    sessions.start(res, user);
    res.json({ user: user.toPublic() });
  });

  router.post('/logout', (_req, res) => {
    sessions.end(res);
    res.status(204).end();
  });

  router.get('/me', sessions.requireUser, (req, res) => {
    res.json({ user: req.user.toPublic() });
  });

  return router;
}
