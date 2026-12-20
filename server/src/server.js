import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { exitWithError, start, stopOnSignal } from './start.js';

const envFile = fileURLToPath(new URL('../.env', import.meta.url));

async function main() {
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const { stop } = await start(loadConfig());
  stopOnSignal(stop);
}

main().catch(exitWithError);
