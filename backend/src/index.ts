import { once } from 'node:events';
import { createApp } from './app';
import { env } from './config/env';
import { createDatabase } from './db';
import { startSessionCleanup } from './modules/auth/session-cleanup';

async function bootstrap() {
  const database = await createDatabase();

  try {
    const server = createApp(database).listen(env.PORT);
    await once(server, 'listening');
    const stopSessionCleanup = startSessionCleanup(database.auth);

    const shutdown = (signal: string) => {
      process.removeListener('SIGINT', handleInterrupt);
      process.removeListener('SIGTERM', handleTerminate);
      console.log(`${signal} received. Shutting down...`);
      stopSessionCleanup();
      server.close(() => {
        database
          .close()
          .catch(() => {
            console.error('Could not close the database connection');
            process.exitCode = 1;
          })
          .finally(() => process.exit());
      });
    };
    const handleInterrupt = () => shutdown('SIGINT');
    const handleTerminate = () => shutdown('SIGTERM');

    process.once('SIGINT', handleInterrupt);
    process.once('SIGTERM', handleTerminate);

    const address = server.address();
    if (address && typeof address === 'object') {
      console.log(`Server started on port ${address.port} (${database.provider})`);
    }
  } catch (error) {
    await database.close();
    throw error;
  }
}

bootstrap().catch((error: unknown) => {
  console.error('Failed to start server', error instanceof Error ? error.message : '');
  process.exitCode = 1;
});
