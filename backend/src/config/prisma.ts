import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { env } from './env';

const databaseUrl = new URL(env.DATABASE_URL);
export const databaseSchema = databaseUrl.searchParams.get('schema') ?? 'public';
const adapter = new PrismaPg(env.DATABASE_URL, { schema: databaseSchema });

export const prisma = new PrismaClient({
  adapter,
  log: ['warn', 'error'],
});
