import { mongo, type QueryFilter } from 'mongoose';
import type { Session } from '../../models/session.model';
import type { User, UserModel } from '../../models/user.model';

type UserData = Pick<User, 'name' | 'email' | 'passwordHash'> & { role?: User['role'] };
type PasswordUpdate = Partial<UserData> & { passwordHash: string };

export class DuplicateEmailError extends Error {}
export class UserNotFoundError extends Error {}

export function publicUser(user: User) {
  const { _id, name, email, role, createdAt, updatedAt } = user;
  return { id: _id.toHexString(), name, email, role, createdAt, updatedAt };
}

function throwUserWriteError(error: unknown): never {
  if (
    error instanceof mongo.MongoServerError &&
    error.code === 11000 &&
    error.keyPattern?.email === 1
  ) {
    throw new DuplicateEmailError();
  }
  throw error;
}

export class UserRepository {
  constructor(private readonly users: UserModel) {}

  async findAll() {
    const users = await this.users.find().sort({ createdAt: -1, _id: -1 }).lean();
    return users.map(publicUser);
  }

  async findById(id: string) {
    const user = await this.users.findById(id).lean();
    return user ? publicUser(user) : null;
  }

  async findCredentials(id: string) {
    const user = await this.users.findById(id).select('passwordHash').lean();
    return user ? { passwordHash: user.passwordHash } : null;
  }

  async create({ name, email, passwordHash, role = 'USER' }: UserData, sessions: Session[] = []) {
    const now = new Date();
    try {
      const user = await this.users.create({
        name,
        email,
        role,
        passwordHash,
        sessions,
        createdAt: now,
        updatedAt: now,
      });
      return publicUser(user);
    } catch (error) {
      throwUserWriteError(error);
    }
  }

  async ensureDefaultAdmin(account: Omit<UserData, 'role'>) {
    try {
      await this.create({ ...account, role: 'ADMIN' });
    } catch (error) {
      if (!(error instanceof DuplicateEmailError)) throw error;
      const existing = await this.users.findOne({ email: account.email }).select('role').lean();
      if (existing?.role !== 'ADMIN') {
        throw new Error('The default admin email belongs to a non-admin account', { cause: error });
      }
    }
  }

  async update(id: string, data: Partial<Omit<UserData, 'passwordHash'>>) {
    const user = await this.updateUser({ _id: id }, data);
    if (!user) throw new UserNotFoundError();
    return user;
  }

  async replacePassword(id: string, data: PasswordUpdate) {
    const user = await this.updateUser({ _id: id }, data, true);
    if (!user) throw new UserNotFoundError();
    return user;
  }

  updateWithPasswordHash(id: string, passwordHash: string, data: PasswordUpdate) {
    return this.updateUser({ _id: id, passwordHash }, data, true);
  }

  async deleteWithPasswordHash(id: string, passwordHash: string) {
    const result = await this.users.deleteOne({ _id: id, passwordHash });
    return result.deletedCount === 1;
  }

  async delete(id: string) {
    const deleted = await this.users.findByIdAndDelete(id).select('_id').lean();
    if (!deleted) throw new UserNotFoundError();
  }

  private async updateUser(
    filter: QueryFilter<User>,
    data: Partial<UserData>,
    revokeSessions = false,
  ) {
    const { name, email, role, passwordHash } = data;
    if (
      name === undefined &&
      email === undefined &&
      role === undefined &&
      passwordHash === undefined
    ) {
      const user = await this.users.findOne(filter).lean();
      return user ? publicUser(user) : null;
    }

    try {
      const user = await this.users
        .findOneAndUpdate(
          filter,
          {
            $set: {
              name,
              email,
              role,
              passwordHash,
              updatedAt: new Date(),
              ...(revokeSessions && { sessions: [] }),
            },
          },
          { returnDocument: 'after', runValidators: true },
        )
        .lean();
      return user ? publicUser(user) : null;
    } catch (error) {
      throwUserWriteError(error);
    }
  }
}
