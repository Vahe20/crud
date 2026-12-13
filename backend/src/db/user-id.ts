import { z } from 'zod';
import { dbProvider } from '../config/provider';
import type { PublicUser } from './types';

const maxPostgresId = 2_147_483_647;

const objectId = z
  .string()
  .regex(/^[a-f0-9]{24}$/i)
  .toLowerCase();

const serialId = z
  .string()
  .regex(/^[1-9][0-9]{0,9}$/)
  .refine((id) => Number(id) <= maxPostgresId, 'Invalid user ID');

export const userIdSchema: z.ZodType<string> = dbProvider === 'mongo' ? objectId : serialId;

const numericId = z.int().positive().max(maxPostgresId).transform(String);

export const accountIdSchema = dbProvider === 'mongo' ? objectId : numericId;
export const routeUserIdSchema =
  dbProvider === 'mongo'
    ? objectId
    : z
        .string()
        .regex(/^[0-9]+$/)
        .transform(Number)
        .pipe(numericId);

export function toApiUser(user: PublicUser) {
  return dbProvider === 'postgres' ? { ...user, id: Number(user.id) } : user;
}
