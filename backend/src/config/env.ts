import 'dotenv/config';
import { isIP } from 'node:net';
import { z } from 'zod';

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
