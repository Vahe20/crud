import { createConnection } from 'mongoose';
import type { Database } from '../types';
import { MongoAuthRepository } from './auth.repository';
import { createUserModel } from './models/user.model';
import { MongoUserRepository } from './user.repository';

export async function createMongoDatabase(
  uri: string,
  dbName?: string,
  auth?: { username: string; password: string },
): Promise<Database> {
  const connection = createConnection(uri, {
    dbName,
    auth,
    autoCreate: false,
    autoIndex: false,
    bufferCommands: false,
    serverSelectionTimeoutMS: 3000,
  });

  try {
    await connection.asPromise();
    const model = createUserModel(connection);
    await model.createIndexes();
    const users = new MongoUserRepository(model);

    return {
      provider: 'mongo',
      users,
      auth: new MongoAuthRepository(model, users),
      async checkReadiness() {
        try {
          if (connection.readyState === 1 && connection.db) {
            await connection.db.command({ ping: 1 }, { timeoutMS: 1000 });
            return true;
          }
        } catch {
          // An unavailable database only affects readiness.
        }
        return false;
      },
      close: () => connection.close(),
    };
  } catch (error) {
    await connection.close();
    throw error;
  }
}
