import { once } from 'node:events';
import { createApp } from './app';
import { connectDB } from './config/database';
import { env, getDatabaseConfig } from './config/env';
import { AuthRepository } from './modules/auth/auth.repository';
import { startSessionCleanup } from './modules/auth/session-cleanup';
import { UserRepository } from './modules/users/user.repository';

async function bootstrap() {
  const { uri, dbName, auth } = getDatabaseConfig();
  const database = await connectDB(uri, dbName, auth).catch((error: unknown) => {
    const detail = error instanceof Error ? error.name : 'unknown error';
    throw new Error(`Could not initialize MongoDB (${detail})`);
  });

  try {
    const users = new UserRepository(database.users);
    const server = createApp(database).listen(env.PORT);
    await once(server, 'listening');
    const stopSessionCleanup = startSessionCleanup(new AuthRepository(database.users, users));

    const shutdown = (signal: string) => {
      process.removeListener('SIGINT', handleInterrupt);
      process.removeListener('SIGTERM', handleTerminate);
      console.log(`${signal} received. Shutting down...`);
      stopSessionCleanup();
      server.close(() => {
        void database.connection.close().catch(() => {
          console.error('Could not close the MongoDB connection');
          process.exitCode = 1;
        });
      });
    };
    const handleInterrupt = () => shutdown('SIGINT');
    const handleTerminate = () => shutdown('SIGTERM');

    process.once('SIGINT', handleInterrupt);
    process.once('SIGTERM', handleTerminate);

    const address = server.address();
    if (address && typeof address === 'object') {
      console.log(`Server started on port ${address.port}`);
    }
  } catch (error) {
    await database.connection.close();
    throw error;
  }
}

bootstrap().catch((error: unknown) => {
  console.error('Failed to start server', error instanceof Error ? error.message : '');
  process.exitCode = 1;
});
