import 'dotenv/config';
import { z } from 'zod';
import { emailAddressSchema, loginEmailSchema } from '../utils/email';

const postgresAdminSchema = z.object({
  DEFAULT_ADMIN_EMAIL: loginEmailSchema,
  DEFAULT_ADMIN_NAME: z.string().trim().min(1),
  DEFAULT_ADMIN_PASSWORD: z.string().min(8),
});

const mongoAdminSchema = postgresAdminSchema.extend({
  DEFAULT_ADMIN_EMAIL: emailAddressSchema,
  DEFAULT_ADMIN_NAME: z.string().trim().min(2),
});

export function getDefaultAdmin(provider: 'postgres' | 'mongo') {
  if (!process.env.DEFAULT_ADMIN_PASSWORD) return null;
  const adminSchema = provider === 'postgres' ? postgresAdminSchema : mongoAdminSchema;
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
