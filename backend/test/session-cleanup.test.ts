import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { PrismaPg } from '@prisma/adapter-pg';
import { PostgresAuthRepository } from '../src/db/postgres/auth.repository';
import { PrismaClient } from '../src/generated/prisma/client';
import { startSessionCleanup } from '../src/modules/auth/session-cleanup';

test('cleans the oldest expired sessions in bounded batches and leaves active sessions', async (t) => {
  const database = await PGlite.create();
  const server = new PGLiteSocketServer({ db: database, host: '127.0.0.1', port: 0 });
  const schema = 'cleanup-tests';

  const migration = await readFile(
    resolve(__dirname, '../prisma/migrations/20261203170000_init_postgresql/migration.sql'),
    'utf8',
  );
  await database.exec('CREATE SCHEMA "cleanup-tests"; SET search_path TO "cleanup-tests";');
  await database.exec(migration);
  await server.start();
  const prisma = new PrismaClient({
    adapter: new PrismaPg(`postgresql://test@${server.getServerConn()}/postgres`, { schema }),
  });
  t.after(async () => {
    await prisma.$disconnect();
    await server.stop();
    await database.close();
  });

  const auth = new PostgresAuthRepository(prisma, schema);
  const user = await prisma.user.create({
    data: { name: 'Test user', email: 'test@example.test' },
  });
  const cutoff = new Date('2030-01-01T00:00:00.000Z');
  await prisma.session.createMany({
    data: [
      { id: 'active', expiresAt: new Date(cutoff.getTime() + 1) },
      { id: 'expires-now', expiresAt: cutoff },
      { id: 'expired-recently', expiresAt: new Date(cutoff.getTime() - 1) },
      { id: 'oldest', expiresAt: new Date(cutoff.getTime() - 2) },
    ].map((session) => ({ ...session, userId: user.id, tokenHash: 'test' })),
  });

  assert.equal(await auth.deleteExpiredSessions(cutoff, 2), 2);
  assert.deepEqual(
    await prisma.session.findMany({ orderBy: { id: 'asc' }, select: { id: true } }),
    [{ id: 'active' }, { id: 'expires-now' }],
  );
  assert.equal(await auth.deleteExpiredSessions(cutoff, 2), 1);
  assert.equal(await auth.deleteExpiredSessions(cutoff, 2), 0);
  assert.deepEqual(await prisma.session.findMany({ select: { id: true } }), [{ id: 'active' }]);
});

test('runs in the background without overlapping and does not reschedule after stopping', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let finish!: (count: number) => void;
  const pending = new Promise<number>((resolve) => {
    finish = resolve;
  });
  const remove = t.mock.fn(() => pending);
  const stop = startSessionCleanup({ deleteExpiredSessions: remove });
  t.after(stop);

  assert.equal(remove.mock.callCount(), 0);
  t.mock.timers.tick(1);
  assert.equal(remove.mock.callCount(), 1);
  t.mock.timers.tick(180_000);
  assert.equal(remove.mock.callCount(), 1);

  stop();
  finish(1);
  await setImmediate();
  t.mock.timers.tick(180_000);
  assert.equal(remove.mock.callCount(), 1);
});

test('retries a failed batch on the next interval and cancels a scheduled pass', async (t) => {
  const now = new Date('2030-01-01T00:00:00.000Z');
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now });
  const warn = t.mock.method(console, 'warn', () => {});
  const remove = t.mock.fn<PostgresAuthRepository['deleteExpiredSessions']>(async () => 0);
  remove.mock.mockImplementationOnce(async () => {
    throw new Error('Test database unavailable');
  });
  const stop = startSessionCleanup({ deleteExpiredSessions: remove });
  t.after(stop);

  t.mock.timers.tick(0);
  await setImmediate();
  assert.deepEqual(remove.mock.calls[0].arguments, [now, 1000]);
  assert.equal(warn.mock.callCount(), 1);

  t.mock.timers.tick(60_000);
  await setImmediate();
  assert.deepEqual(remove.mock.calls[1].arguments, [new Date(now.getTime() + 60_000), 1000]);
  stop();
  t.mock.timers.tick(60_000);
  assert.equal(remove.mock.callCount(), 2);
});
