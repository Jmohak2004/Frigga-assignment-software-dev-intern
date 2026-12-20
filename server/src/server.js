import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { loadConfig } from './config.js';

const envFile = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

async function main() {
  const config = loadConfig();

  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 5000 });
  // Build indexes before accepting traffic: the unique email index is what prevents duplicates.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));

  const server = createApp({ config }).listen(config.port, (err) => {
    if (err) return fail(err);
    console.log(`Lapse is listening on http://localhost:${server.address().port}`);
  });

  const shutdown = () => server.close(() => mongoose.disconnect());
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

function fail(err) {
  console.error(`Could not start: ${err.message}`);
  process.exit(1);
}

main().catch(fail);
