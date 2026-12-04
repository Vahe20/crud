import { Prisma, type PrismaClient } from '../../generated/prisma/client';

type UserData = Pick<Prisma.UserCreateInput, 'name' | 'email' | 'passwordHash' | 'role'>;
type PasswordUpdate = Partial<UserData> & { passwordHash: string };

export const publicUser = {
  id: true,
  name: true,
  email: true,
  role: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

export class UserRepository {
  constructor(private readonly db: PrismaClient) {}
  findAll() {
    return this.db.user.findMany({ select: publicUser, orderBy: { createdAt: 'desc' } });
  }
  findById(id: number) {
    return this.db.user.findUnique({ where: { id }, select: publicUser });
  }
  findCredentials(id: number) {
    return this.db.user.findUnique({ where: { id }, select: { passwordHash: true } });
  }
  create(data: UserData) {
    return this.db.user.create({ data, select: publicUser });
  }
  update(id: number, data: Partial<Omit<UserData, 'passwordHash'>>) {
    return this.db.user.update({ where: { id }, data, select: publicUser });
  }
  replacePassword(where: Prisma.UserWhereUniqueInput, data: PasswordUpdate) {
    return this.db.$transaction(
      async (tx) => {
        const user = await tx.user.update({ where, data, select: publicUser });
        // A separate statement sees any session committed while the user row was locked by login.
        await tx.session.deleteMany({ where: { userId: user.id } });
        return user;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
  async updateWithPasswordHash(id: number, passwordHash: string, data: PasswordUpdate) {
    try {
      return await this.replacePassword({ id, passwordHash }, data);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        return null;
      }
      throw error;
    }
  }
  async deleteWithPasswordHash(id: number, passwordHash: string) {
    const result = await this.db.user.deleteMany({ where: { id, passwordHash } });
    return result.count === 1;
  }
  async delete(id: number) {
    await this.db.user.delete({ where: { id }, select: { id: true } });
  }
}
