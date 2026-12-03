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

  DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }),
  CLIENT_URL: z.url({ protocol: /^https?$/ }).optional(),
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
