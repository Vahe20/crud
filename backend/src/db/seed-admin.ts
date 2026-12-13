import { getDefaultAdmin } from '../config/default-admin';
import { dbProvider } from '../config/provider';
import { hashPassword } from '../utils/password';
import { createDatabase } from '.';
import type { Database } from './types';

export async function runAdminSeed(provider: Database['provider'] = dbProvider) {
  try {
    const admin = getDefaultAdmin(provider);
    if (!admin) throw new Error('Set DEFAULT_ADMIN_PASSWORD to provision the administrator');

    const database = await createDatabase(provider);
    try {
      const { password, ...profile } = admin;
      await database.users.ensureDefaultAdmin({
        ...profile,
        passwordHash: await hashPassword(password),
      });
      console.log(`Administrator is ready: ${profile.email} (${database.provider})`);
    } finally {
      await database.close();
    }
  } catch (error) {
    console.error('Failed to provision administrator', error instanceof Error ? error.message : '');
    process.exitCode = 1;
  }
}
