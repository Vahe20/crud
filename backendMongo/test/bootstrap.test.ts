import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { openTestDatabase } from './mongo-fixture';

type MongoConfig = { uri: string; dbName: string };
type AdminCredentials = { email: string; password: string };

function backendEnvironment(mongo: MongoConfig, admin: AdminCredentials) {
  return {
    NODE_ENV: 'test',
    PORT: '0',
    MONGO_URI: mongo.uri,
    MONGO_DB_NAME: mongo.dbName,
    JWT_ACCESS_SECRET: 'a'.repeat(64),
    JWT_REFRESH_SECRET: 'b'.repeat(64),
    DEFAULT_ADMIN_EMAIL: admin.email,
    DEFAULT_ADMIN_PASSWORD: admin.password,
  };
}

async function withServer<T>(
  cwd: string,
  mongo: MongoConfig,
  admin: AdminCredentials,
  run: (origin: string) => Promise<T>,
): Promise<T> {
  const server = spawn(
    process.execPath,
    ['--import', require.resolve('tsx'), resolve(__dirname, '../src/index.ts')],
    {
      cwd,
      env: backendEnvironment(mongo, admin),
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  const closed = once(server, 'close');
  let errorOutput = '';
  server.stderr.setEncoding('utf8').on('data', (chunk: string) => {
    errorOutput += chunk;
  });
  const output = createInterface({ input: server.stdout });

  try {
    const port = await Promise.race([
      (async () => {
        for await (const line of output) {
          const match = /Server started on port (\d+)/.exec(line);
          if (match) return match[1];
        }
        return undefined;
      })(),
      closed.then(() => undefined),
    ]);
    assert.ok(port, `Server exited before startup: ${errorOutput}`);
    const result = await run(`http://127.0.0.1:${port}`);
    server.kill('SIGTERM');
    assert.deepEqual(await closed, [0, null]);
    return result;
  } finally {
    if (server.exitCode === null && server.signalCode === null) server.kill('SIGKILL');
    await closed;
  }
}

function jsonRequest(
  method: string,
  body: Record<string, unknown>,
  headers?: Record<string, string>,
): RequestInit {
  return {
    method,
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

function authCookie(response: Response) {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .join('; ');
}

test('persists the administrator, registered user and sessions across a backend restart', async (t) => {
  const fixture = await mkdtemp(join(tmpdir(), 'backend-bootstrap-'));
  t.after(() => rm(fixture, { recursive: true, force: true }));
  const mongo = await openTestDatabase(t);
  const admin = { email: 'admin@example.test', password: 'test-admin-password' };
  const updatedAdmin = { email: 'renamed-admin@example.test', password: 'changed-admin-password' };
  const member = { email: 'member@example.test', password: 'test-member-password', name: 'Member' };

  await promisify(execFile)(
    process.execPath,
    ['--import', require.resolve('tsx'), resolve(__dirname, '../src/seed-admin.ts')],
    { cwd: fixture, env: backendEnvironment(mongo, admin), timeout: 10_000 },
  );

  const stored = await withServer(fixture, mongo, admin, async (origin) => {
    const login = await fetch(`${origin}/api/auth/login`, jsonRequest('POST', admin));
    assert.equal(login.status, 200);
    const { user: administrator } = await login.json();
    assert.equal(administrator.role, 'ADMIN');
    assert.match(administrator.id, /^[a-f\d]{24}$/);
    assert.equal('_id' in administrator, false);
    assert.equal('passwordHash' in administrator, false);
    assert.equal('sessions' in administrator, false);

    const updated = await fetch(
      `${origin}/api/users/me`,
      jsonRequest(
        'PATCH',
        {
          accountId: administrator.id,
          currentPassword: admin.password,
          ...updatedAdmin,
        },
        { cookie: authCookie(login) },
      ),
    );
    assert.equal(updated.status, 200);
    assert.equal((await updated.json()).email, updatedAdmin.email);
    const renewed = await fetch(`${origin}/api/auth/login`, jsonRequest('POST', updatedAdmin));
    assert.equal(renewed.status, 200);

    const registered = await fetch(`${origin}/api/auth/register`, jsonRequest('POST', member));
    assert.equal(registered.status, 201);
    const { user: account } = await registered.json();
    assert.equal(account.role, 'USER');
    assert.match(account.id, /^[a-f\d]{24}$/);
    assert.notEqual(account.id, administrator.id);

    const duplicate = await fetch(`${origin}/api/auth/register`, jsonRequest('POST', member));
    assert.equal(duplicate.status, 409);

    return {
      administratorId: administrator.id,
      account,
      adminCookie: authCookie(renewed),
      memberCookie: authCookie(registered),
    };
  });

  await withServer(fixture, mongo, admin, async (origin) => {
    const me = await fetch(`${origin}/api/auth/me`, {
      headers: { cookie: stored.memberCookie },
    });
    assert.equal(me.status, 200);
    assert.deepEqual(await me.json(), { user: stored.account });

    const profile = await fetch(`${origin}/api/users/me`, {
      headers: { cookie: stored.memberCookie },
    });
    assert.equal(profile.status, 200);
    assert.deepEqual(await profile.json(), { user: stored.account });

    const users = await fetch(`${origin}/api/users`, { headers: { cookie: stored.adminCookie } });
    assert.equal(users.status, 200);
    const accounts = await users.json();
    assert.equal(accounts.length, 2);
    assert.ok(
      accounts.some(
        ({ id, email, role }: { id: string; email: string; role: string }) =>
          id === stored.administratorId && email === updatedAdmin.email && role === 'ADMIN',
      ),
    );

    const headers = { cookie: stored.adminCookie };
    const adminUrl = `${origin}/api/users/${stored.administratorId}`;
    const protectedUpdate = await fetch(
      adminUrl,
      jsonRequest('PATCH', { name: 'Changed administrator' }, headers),
    );
    assert.equal(protectedUpdate.status, 403);
    const protectedReset = await fetch(adminUrl, jsonRequest('PATCH', admin, headers));
    assert.equal(protectedReset.status, 403);
    const protectedDelete = await fetch(adminUrl, { method: 'DELETE', headers });
    assert.equal(protectedDelete.status, 403);

    const account = await fetch(`${origin}/api/users/${stored.account.id}`, { headers });
    assert.equal(account.status, 200);
    assert.deepEqual(await account.json(), stored.account);
    const missingUrl = `${origin}/api/users/${'0'.repeat(24)}`;
    const missing = await fetch(missingUrl, { headers });
    assert.equal(missing.status, 404);
    const missingUpdate = await fetch(
      missingUrl,
      jsonRequest('PATCH', { name: 'Missing account' }, headers),
    );
    assert.equal(missingUpdate.status, 404);
    const missingDelete = await fetch(missingUrl, { method: 'DELETE', headers });
    assert.equal(missingDelete.status, 404);
    const numericId = await fetch(`${origin}/api/users/1`, { headers });
    assert.equal(numericId.status, 400);

    const original = await fetch(`${origin}/api/auth/login`, jsonRequest('POST', admin));
    assert.equal(original.status, 401);
    const oldPassword = await fetch(
      `${origin}/api/auth/login`,
      jsonRequest('POST', { email: updatedAdmin.email, password: admin.password }),
    );
    assert.equal(oldPassword.status, 401);
    const login = await fetch(`${origin}/api/auth/login`, jsonRequest('POST', updatedAdmin));
    assert.equal(login.status, 200);
  });
});
