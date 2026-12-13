import { escapeIdentifier } from 'pg';
import { Prisma, type PrismaClient } from '../../generated/prisma/client';
import type { AuthRepository, NewUser, SessionData } from '../types';
import { DuplicateEmailError } from '../errors';
import { publicUserSelect, toDatabaseId, toPublicUser } from './user.repository';

type NewAccount = Pick<NewUser, 'name' | 'email' | 'passwordHash'>;

export class PostgresAuthRepository implements AuthRepository {
  private readonly sessionTable: Prisma.Sql;
  private readonly userTable: Prisma.Sql;

  constructor(
    private readonly db: PrismaClient,
    schema: string,
  ) {
    const quotedSchema = escapeIdentifier(schema);
    this.userTable = Prisma.raw(`${quotedSchema}."User"`);
    this.sessionTable = Prisma.raw(`${quotedSchema}."Session"`);
  }

  async createAccountWithSession(account: NewAccount, session: SessionData) {
    try {
      const user = await this.db.user.create({
        data: { ...account, sessions: { create: session } },
        select: publicUserSelect,
      });
      return toPublicUser(user);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new DuplicateEmailError();
      }
      throw error;
    }
  }

  async findAccountByEmail(email: string) {
    const user = await this.db.user.findUnique({
      where: { email },
      select: { ...publicUserSelect, passwordHash: true },
    });
    return user ? { ...toPublicUser(user), passwordHash: user.passwordHash } : null;
  }

  createSession(userId: string, verifiedPasswordHash: string, session: SessionData) {
    const id = toDatabaseId(userId);
    return this.db.$transaction(
      async (tx) => {
        // Hold the same user row lock as a password change until this session is committed.
        const [user] = await tx.$queryRaw<{ id: number }[]>`
          SELECT id FROM ${this.userTable}
          WHERE id = ${id} AND "passwordHash" = ${verifiedPasswordHash}
          FOR UPDATE
        `;
        if (!user) return false;

        await tx.session.create({ data: { ...session, userId: id } });
        return true;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  async findSessionUser(id: string, userId: string) {
    const session = await this.db.session.findUnique({
      where: { id, userId: toDatabaseId(userId), expiresAt: { gt: new Date() } },
      select: { user: { select: publicUserSelect } },
    });

    return session ? toPublicUser(session.user) : null;
  }

  findRefreshSession(id: string, userId: string, tokenHash: string) {
    return this.db.session.findUnique({
      where: { id, userId: toDatabaseId(userId), tokenHash, expiresAt: { gt: new Date() } },
      select: { expiresAt: true },
    });
  }

  async rotateRefreshToken(id: string, userId: string, currentHash: string, nextHash: string) {
    const result = await this.db.session.updateMany({
      where: {
        id,
        userId: toDatabaseId(userId),
        tokenHash: currentHash,
        expiresAt: { gt: new Date() },
      },
      data: { tokenHash: nextHash },
    });

    return result.count === 1;
  }

  async deleteSession(id: string, userId: string) {
    await this.db.session.deleteMany({ where: { id, userId: toDatabaseId(userId) } });
  }

  deleteExpiredSessions(cutoff: Date, limit: number) {
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL statement_timeout = '4s'`;
      return tx.$executeRaw`
        DELETE FROM ${this.sessionTable} AS session
        USING (
          SELECT id
          FROM ${this.sessionTable}
          WHERE "expiresAt" <= ${cutoff.toISOString()}::timestamp
          ORDER BY "expiresAt"
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED
        ) AS expired
        WHERE session.id = expired.id
      `;
    });
  }
}
