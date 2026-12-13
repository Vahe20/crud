import { z } from 'zod';
import { accountIdSchema } from '../../db/user-id';
import { emailAddressSchema } from '../../utils/email';

export { routeUserIdSchema as userIdSchema } from '../../db/user-id';

export const userRoles = ['ADMIN', 'USER'] as const;

const profileSchema = z.object({
  name: z.string().trim().min(2),
  email: emailAddressSchema,
  password: z.string().min(8),
});

export const createUserSchema = profileSchema.extend({
  role: z.enum(userRoles).optional(),
});

export const updateUserSchema = createUserSchema.partial();
export const updateProfileSchema = profileSchema.partial().extend({
  accountId: accountIdSchema,
  currentPassword: z.string().min(1).optional(),
});
export const deleteProfileSchema = z.object({
  accountId: accountIdSchema,
  currentPassword: z.string().min(1),
});

export type CreateUserDto = z.infer<typeof createUserSchema>;
export type UpdateUserDto = z.infer<typeof updateUserSchema>;
