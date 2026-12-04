import { createConnection } from 'mongoose';
import { createUserModel } from '../models/user.model';

export async function connectDB(
  uri: string,
  dbName?: string,
  auth?: { username: string; password: string },
) {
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
    const users = createUserModel(connection);
    await users.createIndexes();
    return { connection, users };
  } catch (error) {
    await connection.close();
    throw error;
  }
}

export type Database = Awaited<ReturnType<typeof connectDB>>;
