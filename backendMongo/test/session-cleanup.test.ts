import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { AuthRepository } from '../src/modules/auth/auth.repository';
import { startSessionCleanup } from '../src/modules/auth/session-cleanup';
import { UserRepository } from '../src/modules/users/user.repository';
import { openTestDatabase } from './mongo-fixture';

test('cleans the oldest expired sessions in bounded batches and leaves active sessions', async (t) => {
  const { database } = await openTestDatabase(t);
  const users = new UserRepository(database.users);
  const auth = new AuthRepository(database.users, users);
  const passwordHash = 'test-password-hash';
  const user = await users.create({ name: 'Test user', email: 'test@example.test', passwordHash });
  const cutoff = new Date(Date.now() + 60_000);

  for (const [id, offset] of [
    ['active', 1],
    ['expires-now', 0],
    ['expired-recently', -1],
    ['oldest', -2],
  ] as const) {
    assert.equal(
      await auth.createSession(user.id, passwordHash, {
        id,
        expiresAt: new Date(cutoff.getTime() + offset),
        tokenHash: 'test',
      }),
      true,
    );
  }

  assert.equal(await auth.deleteExpiredSessions(cutoff, 2), 2);
  assert.equal(await auth.findSessionUser('oldest', user.id), null);
  assert.equal(await auth.findSessionUser('expired-recently', user.id), null);
  assert.equal((await auth.findSessionUser('expires-now', user.id))?.id, user.id);
  assert.equal((await auth.findSessionUser('active', user.id))?.id, user.id);
  assert.equal(await auth.deleteExpiredSessions(cutoff, 2), 1);
  assert.equal(await auth.deleteExpiredSessions(cutoff, 2), 0);
  assert.equal(await auth.findSessionUser('expires-now', user.id), null);
  assert.equal((await auth.findSessionUser('active', user.id))?.id, user.id);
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
  const remove = t.mock.fn(async (_cutoff: Date, _limit: number) => 0);
  remove.mock.mockImplementationOnce(async () => {
    throw new Error('Test cleanup failure');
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
