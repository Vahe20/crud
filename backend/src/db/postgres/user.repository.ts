import { Prisma, type PrismaClient } from '../../generated/prisma/client';
import { DuplicateEmailError, ProtectedAdministratorError, UserNotFoundError } from '../errors';
import type { NewUser, PasswordUpdate, PublicUser, UserRepository } from '../types';

export const publicUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

type UserRow = Prisma.UserGetPayload<{ select: typeof publicUserSelect }>;

export function toPublicUser(row: UserRow): PublicUser {
  return { ...row, id: String(row.id) };
}

// Callers validate IDs with userIdSchema, so the string is always a decimal integer.
export function toDatabaseId(id: string) {
  return Number(id);
}

function rethrowWriteError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') throw new DuplicateEmailError();
    if (error.code === 'P2025') throw new UserNotFoundError();
  }
  throw error;
}

export class PostgresUserRepository implements UserRepository {
  constructor(private readonly db: PrismaClient) {}

  async findAll() {
    const users = await this.db.user.findMany({
      select: publicUserSelect,
      orderBy: { createdAt: 'desc' },
    });
    return users.map(toPublicUser);
  }

  async findById(id: string) {
    const user = await this.db.user.findUnique({
      where: { id: toDatabaseId(id) },
      select: publicUserSelect,
    });
    return user ? toPublicUser(user) : null;
  }

  findCredentials(id: string) {
    return this.db.user.findUnique({
      where: { id: toDatabaseId(id) },
      select: { passwordHash: true },
    });
  }

  async create(data: NewUser) {
    try {
      return toPublicUser(await this.db.user.create({ data, select: publicUserSelect }));
    } catch (error) {
      return rethrowWriteError(error);
    }
  }

  async update(id: string, data: Partial<Pick<NewUser, 'name' | 'email'>>) {
    try {
      return await this.updateWhere({ id: toDatabaseId(id) }, data);
    } catch (error) {
      return rethrowWriteError(error);
    }
  }

  async updateMember(id: string, { passwordHash, ...data }: Partial<NewUser>) {
    const databaseId = toDatabaseId(id);
    const where = { id: databaseId, role: 'USER' } satisfies Prisma.UserWhereUniqueInput;
    try {
      return passwordHash === undefined
        ? await this.updateWhere(where, data)
        : await this.replacePasswordWhere(where, { ...data, passwordHash });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        return this.throwMemberWriteError(databaseId, 'modified');
      }
      return rethrowWriteError(error);
    }
  }

  async updateWithPasswordHash(id: string, passwordHash: string, data: PasswordUpdate) {
    try {
      return await this.replacePasswordWhere({ id: toDatabaseId(id), passwordHash }, data);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        return null;
      }
      return rethrowWriteError(error);
    }
  }

  async deleteWithPasswordHash(id: string, passwordHash: string) {
    const result = await this.db.user.deleteMany({
      where: { id: toDatabaseId(id), passwordHash },
    });
    return result.count === 1;
  }

  async deleteMember(id: string) {
    const databaseId = toDatabaseId(id);
    const result = await this.db.user.deleteMany({ where: { id: databaseId, role: 'USER' } });
    if (!result.count) await this.throwMemberWriteError(databaseId, 'deleted');
  }

  async ensureDefaultAdmin({ name, email, passwordHash }: Omit<NewUser, 'role'>) {
    const existing = await this.db.user.findUnique({
      where: { email },
      select: { id: true, role: true },
    });
    if (existing?.role === 'USER') {
      throw new Error('The default admin email belongs to a non-admin account');
    }

    if (existing) {
      await this.replacePasswordWhere(
        { id: existing.id, email, role: 'ADMIN' },
        { name, passwordHash },
      );
      return;
    }

    // A concurrent registration must fail this create rather than update the new account.
    await this.create({ email, name, passwordHash, role: 'ADMIN' });
  }

  private async throwMemberWriteError(
    id: number,
    operation: 'modified' | 'deleted',
  ): Promise<never> {
    const user = await this.db.user.findUnique({ where: { id }, select: { role: true } });
    if (user?.role === 'ADMIN') throw new ProtectedAdministratorError(operation);
    throw new UserNotFoundError();
  }

  private async updateWhere(
    where: Prisma.UserWhereUniqueInput,
    data: Partial<Omit<NewUser, 'passwordHash'>>,
  ) {
    const user = await this.db.user.update({ where, data, select: publicUserSelect });
    return toPublicUser(user);
  }

  private replacePasswordWhere(where: Prisma.UserWhereUniqueInput, data: PasswordUpdate) {
    return this.db.$transaction(
      async (tx) => {
        const user = await tx.user.update({ where, data, select: publicUserSelect });
        // A separate statement sees any session committed while the user row was locked by login.
        await tx.session.deleteMany({ where: { userId: user.id } });
        return toPublicUser(user);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
}
