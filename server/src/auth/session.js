import jwt from 'jsonwebtoken';
import { unauthorized } from '../lib/httpError.js';
import { User } from './user.model.js';

const COOKIE_NAME = 'lapse_session';
const ALGORITHM = 'HS256';
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Sessions are a signed JWT in a cookie. httpOnly keeps it away from scripts, and SameSite=Lax
 * stops other sites from sending it with state-changing requests.
 */
export function createSessions({ jwtSecret, sessionDays, cookieSecure }) {
  const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: cookieSecure, path: '/' };

  return {
    start(res, user) {
      const token = jwt.sign({}, jwtSecret, {
        algorithm: ALGORITHM,
        subject: user.id,
        expiresIn: `${sessionDays}d`,
      });
      res.cookie(COOKIE_NAME, token, { ...cookieOptions, maxAge: sessionDays * DAY_MS });
    },

    end(res) {
      res.clearCookie(COOKIE_NAME, cookieOptions);
    },

    async requireUser(req, _res, next) {
      let userId;
      try {
        userId = jwt.verify(req.cookies[COOKIE_NAME], jwtSecret, { algorithms: [ALGORITHM] }).sub;
      } catch {
        throw unauthorized();
      }
      req.user = await User.findById(userId);
      if (!req.user) throw unauthorized();
      next();
    },
  };
}
