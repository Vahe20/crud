import assert from 'node:assert/strict';
import { createServer, type Socket } from 'node:net';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { createPostgresDatabase } from '../src/db/postgres/database';
import { createDatabaseReadinessCheck } from '../src/db/postgres/readiness';

test('readiness follows database availability while liveness stays up', async (t) => {
  const db = await PGlite.create();
  const databaseServer = new PGLiteSocketServer({
    db,
    host: '127.0.0.1',
    port: 0,
    maxConnections: 2,
  });
  await databaseServer.start();
  let databaseRunning = true;
  t.after(async () => {
    if (databaseRunning) await databaseServer.stop();
    await db.close();
  });

  process.env.NODE_ENV = 'test';
  process.env.DB_PROVIDER = 'postgres';
  const url = `postgresql://test@${databaseServer.getServerConn()}/postgres`;
  process.env.JWT_ACCESS_SECRET = 'a'.repeat(64);
  process.env.JWT_REFRESH_SECRET = 'b'.repeat(64);
  process.env.TRUSTED_PROXY_IPS = '192.0.2.10, 2001:db8:1::/64';
  const { createApp } = await import('../src/app');

  const database = await createPostgresDatabase({ url, schema: 'public', maxConnections: 1 });
  t.after(() => database.close());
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

  await databaseServer.stop();
  databaseRunning = false;
  const unavailable = await fetch(`${origin}/ready`);
  assert.equal(unavailable.status, 503);
  assert.deepEqual(await unavailable.json(), { status: 'unavailable' });
  const live = await fetch(`${origin}/health`);
  assert.equal(live.status, 200);
  assert.deepEqual(await live.json(), { status: 'ok' });
});

test('database readiness times out and shares overlapping probes', async (t) => {
  const sockets = new Set<Socket>();
  let connections = 0;
  // Accept a TCP connection without completing the PostgreSQL handshake.
  const server = createServer((socket) => {
    connections += 1;
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });
  t.after(() => {
    for (const socket of sockets) socket.destroy();
    return new Promise<void>((resolve) => server.close(() => resolve()));
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const check = createDatabaseReadinessCheck(`postgresql://test@127.0.0.1:${address.port}/test`);

  const first = check();
  const second = check();
  assert.equal(first, second);
  assert.equal(await first, false);
  assert.equal(connections, 1);
  assert.equal(await check(), false);
  assert.equal(connections, 2);
});
