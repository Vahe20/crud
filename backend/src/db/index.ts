import { getMongoConfig, getPostgresConfig } from '../config/database';
import { dbProvider } from '../config/provider';
import type { Database } from './types';

// Only the selected driver is loaded, so the other one never has to be configured at runtime.
export async function createDatabase(provider = dbProvider): Promise<Database> {
  if (provider === 'mongo') {
    const { uri, dbName, auth } = getMongoConfig();
    const { createMongoDatabase } = await import('./mongo/database');
    return createMongoDatabase(uri, dbName, auth).catch((error: unknown) => {
      const detail = error instanceof Error ? error.name : 'unknown error';
      throw new Error(`Could not initialize MongoDB (${detail})`);
    });
  }

  const { createPostgresDatabase } = await import('./postgres/database');
  return createPostgresDatabase(getPostgresConfig());
}
