import 'dotenv/config';
import { z } from 'zod';

// Read on its own so modules that depend on the database type do not need the whole environment.
export const dbProvider = z
  .enum(['postgres', 'mongo'])
  .default('postgres')
  .parse(process.env.DB_PROVIDER);
