import type { AuthRepository, NewUser, SessionData } from '../types';
import type { User, UserModel } from './models/user.model';
import { publicUser, type MongoUserRepository } from './user.repository';

type NewAccount = Pick<NewUser, 'name' | 'email' | 'passwordHash'>;

export class MongoAuthRepository implements AuthRepository {
  constructor(
    private readonly accounts: UserModel,
    private readonly users: MongoUserRepository,
  ) {}

  createAccountWithSession(account: NewAccount, session: SessionData) {
    return this.users.create(account, [session]);
  }

  async findAccountByEmail(email: string) {
    const user = await this.accounts.findOne({ email }).select('+passwordHash').lean();
    return user ? { ...publicUser(user), passwordHash: user.passwordHash } : null;
  }

  async createSession(userId: string, verifiedPasswordHash: string, session: SessionData) {
    const result = await this.accounts.updateOne(
      { _id: userId, passwordHash: verifiedPasswordHash },
      { $push: { sessions: session } },
    );
    return result.modifiedCount === 1;
  }

  async findSessionUser(id: string, userId: string) {
    const user = await this.accounts
      .findOne({ _id: userId, sessions: { $elemMatch: { id, expiresAt: { $gt: new Date() } } } })
      .lean();
    return user ? publicUser(user) : null;
  }

  async findRefreshSession(id: string, userId: string, tokenHash: string) {
    const filter = { id, tokenHash, expiresAt: { $gt: new Date() } };
    const user = await this.accounts
      .findOne(
        { _id: userId, sessions: { $elemMatch: filter } },
        { sessions: { $elemMatch: filter } },
      )
      .lean();
    const session = user?.sessions[0];
    return session ? { expiresAt: session.expiresAt } : null;
  }

  async rotateRefreshToken(id: string, userId: string, currentHash: string, nextHash: string) {
    const result = await this.accounts.updateOne(
      {
        _id: userId,
        sessions: { $elemMatch: { id, tokenHash: currentHash, expiresAt: { $gt: new Date() } } },
      },
      { $set: { 'sessions.$.tokenHash': nextHash } },
    );
    return result.modifiedCount === 1;
  }

  async deleteSession(id: string, userId: string) {
    await this.accounts.updateOne({ _id: userId }, { $pull: { sessions: { id } } });
  }

  async deleteExpiredSessions(cutoff: Date, limit: number) {
    const expired = await this.accounts.aggregate<{ _id: User['_id']; sessionId: string }>([
      { $match: { 'sessions.expiresAt': { $lte: cutoff } } },
      { $unwind: '$sessions' },
      { $match: { 'sessions.expiresAt': { $lte: cutoff } } },
      { $sort: { 'sessions.expiresAt': 1 } },
      { $limit: limit },
      { $project: { sessionId: '$sessions.id' } },
    ]);
    if (expired.length === 0) return 0;

    const result = await this.accounts.bulkWrite(
      expired.map(({ _id, sessionId }) => ({
        updateOne: {
          filter: { _id },
          update: { $pull: { sessions: { id: sessionId, expiresAt: { $lte: cutoff } } } },
        },
      })),
      { ordered: false },
    );
    return result.modifiedCount;
  }
}
