import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import morgan from 'morgan';
import { authRoutes } from './auth/auth.routes.js';
import { createSessions } from './auth/session.js';
import { certificateRoutes } from './certificates/certificate.routes.js';
import { readCertificate } from './certificates/certificate.service.js';
import { itemRoutes } from './items/item.routes.js';
import { errorHandler, unknownRoute } from './middleware/errorHandler.js';
import { rateLimiter } from './middleware/rateLimiter.js';

const CLIENT_BUILD = fileURLToPath(new URL('../../client/dist', import.meta.url));
const DEFAULT_LIMITS = { authPerQuarterHour: 20, lookupsPerQuarterHour: 60 };

/** Builds the app without opening a port or a database connection, so tests can drive it. */
export function createApp({
  config,
  limits = DEFAULT_LIMITS,
  requestLog = true,
  certificateReader = readCertificate,
  clientDir = CLIENT_BUILD,
}) {
  const app = express();
  const sessions = createSessions(config);

  app.set('trust proxy', config.trustProxy);
  app.use(
    helmet({
      // Only ask browsers to upgrade to HTTPS when the deployment actually serves it.
      contentSecurityPolicy: {
        directives: { upgradeInsecureRequests: config.cookieSecure ? [] : null },
      },
    }),
  );
  if (requestLog) app.use(morgan('tiny'));
  app.use(express.json({ limit: '20kb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    const connected = mongoose.connection.readyState === mongoose.ConnectionStates.connected;
    res.status(connected ? 200 : 503).json({ database: connected ? 'up' : 'down' });
  });
  app.use(
    '/api/auth',
    authRoutes({
      sessions,
      limiter: rateLimiter({ windowMinutes: 15, limit: limits.authPerQuarterHour }),
    }),
  );
  app.use('/api/items', sessions.requireUser, itemRoutes());
  app.use(
    '/api/certificates',
    sessions.requireUser,
    certificateRoutes({
      readCertificate: certificateReader,
      limiter: rateLimiter({
        windowMinutes: 15,
        limit: limits.lookupsPerQuarterHour,
        keyGenerator: (req) => req.user.id,
      }),
    }),
  );

  app.use('/api', unknownRoute);
  if (existsSync(clientDir)) serveClient(app, clientDir);
  app.use(errorHandler);
  return app;
}

/** Serves the built React app, if there is one. In development Vite does this instead. */
function serveClient(app, clientDir) {
  // Vite puts a content hash in these names, so a changed file always gets a new URL.
  app.use('/assets', express.static(`${clientDir}/assets`, { immutable: true, maxAge: '1y' }));
  app.use('/assets', unknownRoute);
  app.use(express.static(clientDir));
  // Any other page address belongs to the client-side router.
  app.get('/{*path}', (_req, res) => res.sendFile('index.html', { root: clientDir }));
}
