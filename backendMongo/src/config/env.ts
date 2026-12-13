import 'dotenv/config';
import { isIP } from 'node:net';
import { z } from 'zod';
import { emailAddressSchema } from '../utils/email';

const proxyAddress = z.string().refine((entry) => {
  const [address, prefix, extra] = entry.split('/');
  const version = isIP(address);
  if (!version || extra !== undefined) return false;
  if (prefix === undefined) return true;
  return /^[1-9]\d{0,2}$/.test(prefix) && Number(prefix) <= (version === 4 ? 32 : 128);
}, 'Expected a trusted proxy IP address or nonzero CIDR range');

const envSchema = z.object({
  PORT: z.coerce.number().default(3000),

  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),

  CLIENT_URL: z.url({ protocol: /^https?$/ }).optional(),
  // Overrides the Secure flag of auth cookies. By default it is enabled in production or with an HTTPS CLIENT_URL.
  COOKIE_SECURE: z.enum(['true', 'false']).optional(),
  TRUSTED_PROXY_IPS: z
    .string()
    .transform((value) => (value.trim() ? value.split(',').map((address) => address.trim()) : []))
    .pipe(z.array(proxyAddress))
    .prefault(''),

  JWT_ACCESS_SECRET: z.string().min(64),
  JWT_REFRESH_SECRET: z.string().min(64),
});

export const env = envSchema.parse(process.env);

if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
  throw new Error('JWT secrets must be different');
}

export const cookieSecure =
  env.COOKIE_SECURE !== undefined
    ? env.COOKIE_SECURE === 'true'
    : env.NODE_ENV === 'production' ||
      (env.CLIENT_URL !== undefined && new URL(env.CLIENT_URL).protocol === 'https:');

const adminSchema = z.object({
  DEFAULT_ADMIN_EMAIL: emailAddressSchema,
  DEFAULT_ADMIN_NAME: z.string().trim().min(2),
  DEFAULT_ADMIN_PASSWORD: z.string().min(8),
});

export function getDefaultAdmin() {
  if (!process.env.DEFAULT_ADMIN_PASSWORD) return null;
  // Report invalid configuration without logging any supplied credentials.
  const result = adminSchema.safeParse({
    ...process.env,
    DEFAULT_ADMIN_NAME: process.env.DEFAULT_ADMIN_NAME?.trim() || 'Admin User',
  });
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Invalid default administrator configuration: ${fields}`);
  }
  return {
    name: result.data.DEFAULT_ADMIN_NAME,
    email: result.data.DEFAULT_ADMIN_EMAIL,
    password: result.data.DEFAULT_ADMIN_PASSWORD,
  };
}

export function getDatabaseConfig() {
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
