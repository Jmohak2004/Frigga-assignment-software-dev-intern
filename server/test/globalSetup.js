import { MongoMemoryServer } from 'mongodb-memory-server';

/** Starts one real mongod for the run. Each test file then uses its own database on it. */
export default async function setup(project) {
  const mongod = await MongoMemoryServer.create();
  project.provide('mongoUri', mongod.getUri());
  return () => mongod.stop();
}
