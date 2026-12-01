import { MongoMemoryServer } from 'mongodb-memory-server';

// Starts one throwaway MongoDB for the whole test run.
export default async function setup({ provide }) {
  const server = await MongoMemoryServer.create();
  provide('mongoUri', server.getUri());
  return () => server.stop();
}
