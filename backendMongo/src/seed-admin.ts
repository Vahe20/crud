import { connectDB } from './config/database';
import { getDatabaseConfig, getDefaultAdmin } from './config/env';
import { UserRepository } from './modules/users/user.repository';
import { hashPassword } from './utils/password';

async function seedAdmin() {
  const admin = getDefaultAdmin();
  if (!admin) throw new Error('Set DEFAULT_ADMIN_PASSWORD to provision the administrator');

  const { uri, dbName, auth } = getDatabaseConfig();
  const database = await connectDB(uri, dbName, auth).catch((error: unknown) => {
    const detail = error instanceof Error ? error.name : 'unknown error';
    throw new Error(`Could not initialize MongoDB (${detail})`);
  });

  try {
    const { password, ...profile } = admin;
    const users = new UserRepository(database.users);
    await users.ensureDefaultAdmin({ ...profile, passwordHash: await hashPassword(password) });
    console.log('Administrator is ready');
  } finally {
    await database.connection.close();
  }
}

seedAdmin().catch((error: unknown) => {
  console.error('Failed to provision administrator', error instanceof Error ? error.message : '');
  process.exitCode = 1;
});
