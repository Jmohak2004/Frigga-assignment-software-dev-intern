import { once } from 'node:events';
import mongoose from 'mongoose';
import { createApp } from './app.js';

/** Connects to MongoDB, then serves the app until the process is asked to stop. */
export async function start(config) {
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 5000 });
  // Build indexes before accepting traffic: the unique email index is what prevents duplicates.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));

  const server = createApp({ config }).listen(config.port);
  await once(server, 'listening');
  console.log(`Lapse is listening on http://localhost:${server.address().port}`);

  // Let requests in flight finish before dropping the database connection.
  async function stop() {
    server.close();
    server.closeIdleConnections();
    await once(server, 'close');
    await mongoose.disconnect();
  }
  return { stop };
}

export function stopOnSignal(stop) {
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, stop);
}

export function exitWithError(err) {
  console.error(`Could not start: ${err.message}`);
  process.exit(1);
}
