import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openTestDatabase } from './mongo-fixture';

test('readiness requires MongoDB while liveness remains available', async (t) => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_ACCESS_SECRET = 'a'.repeat(64);
  process.env.JWT_REFRESH_SECRET = 'b'.repeat(64);
  process.env.TRUSTED_PROXY_IPS = '192.0.2.10, 2001:db8:1::/64';
  const { createApp } = await import('../src/app');

  const { database } = await openTestDatabase(t);
  const app = createApp(database);
  const trustProxy = app.get('trust proxy fn') as (address: string) => boolean;
  assert.equal(trustProxy('192.0.2.10'), true);
  assert.equal(trustProxy('2001:db8:1::5'), true);
  assert.equal(trustProxy('192.0.2.11'), false);
  const server = app.listen(0, '127.0.0.1');
  t.after(
    () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  );
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;

  const ready = await fetch(`${origin}/ready`);
  assert.equal(ready.status, 200);
  assert.equal(ready.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await ready.json(), { status: 'ready' });

  await database.connection.close();
  const unavailable = await fetch(`${origin}/ready`);
  assert.equal(unavailable.status, 503);

  const live = await fetch(`${origin}/health`);
  assert.equal(live.status, 200);
  assert.deepEqual(await live.json(), { status: 'ok' });
});
