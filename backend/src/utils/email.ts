import { z } from 'zod';

// Existing accounts may still sign in with addresses saved before validation was enforced.
export const loginEmailSchema = z.string().trim().toLowerCase().min(1);

export const emailAddressSchema = loginEmailSchema.pipe(z.email().max(254));
