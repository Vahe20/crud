import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client';
import type { Database } from '../types';
import { PostgresAuthRepository } from './auth.repository';
import { createDatabaseReadinessCheck } from './readiness';
import { PostgresUserRepository } from './user.repository';

type PostgresOptions = { url: string; schema: string; maxConnections?: number };

export async function createPostgresDatabase({
  url,
  schema,
  maxConnections,
}: PostgresOptions): Promise<Database> {
  const adapter = new PrismaPg(
    { connectionString: url, ...(maxConnections ? { max: maxConnections } : {}) },
    { schema },
  );
  const prisma = new PrismaClient({ adapter, log: ['warn', 'error'] });
  await prisma.$connect();

  return {
    provider: 'postgres',
    users: new PostgresUserRepository(prisma),
    auth: new PostgresAuthRepository(prisma, schema),
    checkReadiness: createDatabaseReadinessCheck(url),
    close: () => prisma.$disconnect(),
  };
}
