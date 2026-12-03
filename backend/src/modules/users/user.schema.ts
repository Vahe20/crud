import { z } from 'zod';
import { Role } from '../../generated/prisma/enums';
import { emailAddressSchema } from '../../utils/email';

export const userIdSchema = z
  .string()
  .regex(/^[0-9]+$/)
  .transform(Number)
  .pipe(z.int().positive());

const profileSchema = z.object({
  name: z.string().trim().min(2),
  email: emailAddressSchema,
  password: z.string().min(8),
});

export const createUserSchema = profileSchema.extend({
  role: z.enum(Role).optional(),
});

export const updateUserSchema = createUserSchema.partial();
export const updateProfileSchema = profileSchema.partial().extend({
  accountId: z.int().positive(),
  currentPassword: z.string().min(1).optional(),
});
export const deleteProfileSchema = z.object({
  accountId: z.int().positive(),
  currentPassword: z.string().min(1),
});

export type CreateUserDto = z.infer<typeof createUserSchema>;
export type UpdateUserDto = z.infer<typeof updateUserSchema>;
