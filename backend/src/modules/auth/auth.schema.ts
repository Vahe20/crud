import { z } from 'zod';
import { emailAddressSchema, loginEmailSchema } from '../../utils/email';

export const loginSchema = z.object({
  email: loginEmailSchema,
  password: z.string().min(1),
});

export const registerSchema = loginSchema.extend({
  email: emailAddressSchema,
  name: z.string().trim().min(2),
  password: z.string().min(8),
});

export type RegisterDto = z.infer<typeof registerSchema>;
export type LoginDto = z.infer<typeof loginSchema>;
