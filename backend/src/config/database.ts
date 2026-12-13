import 'dotenv/config';
import { z } from 'zod';

export function getPostgresConfig() {
  const result = z
    .object({ DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }) })
    .safeParse(process.env);
  if (!result.success) {
    throw new Error('Set DATABASE_URL to a PostgreSQL connection string');
  }
  const { DATABASE_URL } = result.data;
  return {
    url: DATABASE_URL,
    schema: new URL(DATABASE_URL).searchParams.get('schema') ?? 'public',
  };
}

export function getMongoConfig() {
  const result = z
    .object({
      MONGO_URI: z.string().regex(/^mongodb(?:\+srv)?:\/\//),
      MONGO_DB_NAME: z.string().min(1).optional(),
      MONGO_USER: z.string().min(1).optional(),
      MONGO_PASSWORD: z.string().min(1).optional(),
    })
    .safeParse(process.env);
  if (!result.success) {
    throw new Error('Set MONGO_URI to a MongoDB connection string and optionally MONGO_DB_NAME');
  }
  const { MONGO_URI, MONGO_DB_NAME, MONGO_USER, MONGO_PASSWORD } = result.data;
  if ((MONGO_USER === undefined) !== (MONGO_PASSWORD === undefined)) {
    throw new Error(
      'Set both MONGO_USER and MONGO_PASSWORD when using separate MongoDB credentials',
    );
  }
  const auth =
    MONGO_USER !== undefined && MONGO_PASSWORD !== undefined
      ? { username: MONGO_USER, password: MONGO_PASSWORD }
      : undefined;
  return { uri: MONGO_URI, dbName: MONGO_DB_NAME, auth };
}
