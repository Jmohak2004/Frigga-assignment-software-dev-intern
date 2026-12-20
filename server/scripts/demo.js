/*
 * Runs Lapse with sample data on a temporary in-memory MongoDB, so it can be tried without
 * installing or configuring anything. All data is lost when it stops.
 */
import { randomBytes } from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { registerUser } from '../src/auth/auth.service.js';
import { loadConfig } from '../src/config.js';
import { Item } from '../src/items/item.model.js';
import { addDays, today } from '../src/lib/dates.js';
import { exitWithError, start, stopOnSignal } from '../src/start.js';

const ACCOUNT = { name: 'Demo', email: 'demo@example.com', password: 'demo-password' };

// name, type, environment, owner, days until expiry, notice days, extra fields
const SAMPLES = [
  ['Payments gateway API key', 'secret', 'production', 'Payments', -4, 14],
  ['github.com TLS', 'certificate', 'production', 'Platform', 9, 30, { hostname: 'github.com' }],
  ['example.com registration', 'domain', 'production', 'IT', 24, 60],
  ['CI deploy token', 'secret', 'staging', 'Platform', 0, 7],
  ['Error tracking licence', 'licence', 'production', 'Finance', 75, 45],
  [
    'Expired certificate example',
    'certificate',
    'development',
    'Platform',
    120,
    30,
    { hostname: 'expired.badssl.com', notes: 'Check it live: the host serves an expired one.' },
  ],
  ['VPN root certificate', 'certificate', 'production', 'Security', 410, 90],
];

async function seed() {
  const user = await registerUser(ACCOUNT);
  await Item.create(
    SAMPLES.map(([name, type, environment, owner, daysLeft, noticeDays, extra]) => {
      const expiresOn = addDays(today(), daysLeft);
      const renewBy = addDays(expiresOn, -noticeDays);
      return {
        userId: user.id,
        ...{ name, type, environment, owner, expiresOn, noticeDays, renewBy },
        renewals: [
          {
            previousExpiresOn: addDays(expiresOn, -365),
            newExpiresOn: expiresOn,
            note: 'Annual renewal',
            renewedAt: addDays(expiresOn, -380),
          },
        ].filter((renewal) => renewal.renewedAt < new Date()),
        ...extra,
      };
    }),
  );
}

async function main() {
  const mongod = await MongoMemoryServer.create();
  const { stop } = await start(
    loadConfig({
      PORT: process.env.PORT,
      MONGODB_URI: mongod.getUri('lapse'),
      JWT_SECRET: randomBytes(48).toString('base64url'),
    }),
  );
  await seed();
  console.log(`Sign in with ${ACCOUNT.email} / ${ACCOUNT.password}`);
  stopOnSignal(async () => {
    await stop();
    await mongod.stop();
  });
}

main().catch(exitWithError);
