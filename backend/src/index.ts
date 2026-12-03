import { createApp } from './app';
import { env } from './config/env';
import { databaseSchema, prisma } from './config/prisma';
import { AuthRepository } from './modules/auth/auth.repository';
import { startSessionCleanup } from './modules/auth/session-cleanup';

async function bootstrap() {
  await prisma.$connect();

  const server = createApp().listen(env.PORT, () => {
    console.log(`Server started on port ${env.PORT}`);
  });
  const stopSessionCleanup = startSessionCleanup(new AuthRepository(prisma, databaseSchema));

  const shutdown = async (signal: string) => {
    console.log(`${signal} received. Shutting down...`);
    stopSessionCleanup();
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  };

  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch(async (error) => {
  console.error('Failed to start server', error);
  await prisma.$disconnect();
  process.exit(1);
});
