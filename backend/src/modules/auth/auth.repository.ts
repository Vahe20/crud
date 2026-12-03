import { escapeIdentifier } from 'pg';
import { Prisma, type PrismaClient } from '../../generated/prisma/client';
import { publicUser } from '../users/user.repository';

type NewAccount = Pick<Prisma.UserCreateInput, 'name' | 'email' | 'passwordHash'>;
type SessionData = Pick<Prisma.SessionCreateInput, 'id' | 'tokenHash' | 'expiresAt'>;

export class AuthRepository {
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

  createAccountWithSession(account: NewAccount, session: SessionData) {
    return this.db.user.create({
      data: { ...account, sessions: { create: session } },
      select: publicUser,
    });
  }

  findAccountByEmail(email: string) {
    return this.db.user.findUnique({
      where: { email },
      select: { ...publicUser, passwordHash: true },
    });
  }

  createSession(userId: number, verifiedPasswordHash: string, session: SessionData) {
    return this.db.$transaction(
      async (tx) => {
        // Hold the same user row lock as a password change until this session is committed.
        const [user] = await tx.$queryRaw<{ id: number }[]>`
          SELECT id FROM ${this.userTable}
          WHERE id = ${userId} AND "passwordHash" = ${verifiedPasswordHash}
          FOR UPDATE
        `;
        if (!user) return false;

        await tx.session.create({ data: { ...session, userId } });
        return true;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  async findSessionUser(id: string, userId: number) {
    const session = await this.db.session.findUnique({
      where: { id, userId, expiresAt: { gt: new Date() } },
      select: { user: { select: publicUser } },
    });

    return session?.user ?? null;
  }

  findRefreshSession(id: string, userId: number, tokenHash: string) {
    return this.db.session.findUnique({
      where: { id, userId, tokenHash, expiresAt: { gt: new Date() } },
      select: { expiresAt: true },
    });
  }

  async rotateRefreshToken(id: string, currentHash: string, nextHash: string) {
    const result = await this.db.session.updateMany({
      where: { id, tokenHash: currentHash, expiresAt: { gt: new Date() } },
      data: { tokenHash: nextHash },
    });

    return result.count === 1;
  }

  deleteSession(id: string, userId: number) {
    return this.db.session.deleteMany({ where: { id, userId } });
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
