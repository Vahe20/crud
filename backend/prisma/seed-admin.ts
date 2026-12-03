import type { PrismaClient } from '../src/generated/prisma/client';
import { UserRepository } from '../src/modules/users/user.repository';
import { hashPassword } from '../src/utils/password';

type DefaultAdmin = { email: string; name: string; password: string };

export async function seedDefaultAdmin(db: PrismaClient, { email, name, password }: DefaultAdmin) {
  const existing = await db.user.findUnique({ where: { email }, select: { id: true, role: true } });
  if (existing?.role === 'USER') {
    throw new Error('The default admin email belongs to a non-admin account');
  }

  const users = new UserRepository(db);
  const passwordHash = await hashPassword(password);
  if (existing) {
    return users.replacePassword({ id: existing.id, email, role: 'ADMIN' }, { name, passwordHash });
  }

  // A concurrent registration must fail this create rather than update the new account.
  return users.create({ email, name, passwordHash, role: 'ADMIN' });
}
