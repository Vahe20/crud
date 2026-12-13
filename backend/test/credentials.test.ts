import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { PrismaPg } from '@prisma/adapter-pg';
import { PostgresAuthRepository } from '../src/db/postgres/auth.repository';
import { PostgresUserRepository } from '../src/db/postgres/user.repository';
import { PrismaClient } from '../src/generated/prisma/client';
import type { AuthService } from '../src/modules/auth/auth.service';
import { UserService } from '../src/modules/users/user.service';
import { hashPassword } from '../src/utils/password';

process.env.NODE_ENV = 'test';
process.env.DB_PROVIDER = 'postgres';
process.env.DATABASE_URL = 'postgresql://test@127.0.0.1:1/test';
process.env.JWT_ACCESS_SECRET = 'a'.repeat(64);
process.env.JWT_REFRESH_SECRET = 'b'.repeat(64);

const originalPassword = 'test-original-password';
const newPassword = 'test-replacement-password';
const schema = 'credential_tests';
let database: PGlite | undefined;
let server: PGLiteSocketServer | undefined;
let db: PrismaClient;
let authRepository: PostgresAuthRepository;
let userRepository: PostgresUserRepository;
let auth: AuthService;
let users: UserService;

before(async () => {
  const migration = await readFile(
    resolve(__dirname, '../prisma/migrations/20261203170000_init_postgresql/migration.sql'),
    'utf8',
  );
  database = await PGlite.create();
  await database.exec(`CREATE SCHEMA ${schema}; SET search_path TO ${schema};`);
  await database.exec(migration);
  server = new PGLiteSocketServer({ db: database, host: '127.0.0.1', port: 0, maxConnections: 1 });
  await server.start();

  db = new PrismaClient({
    adapter: new PrismaPg(
      { connectionString: `postgresql://test@${server.getServerConn()}/postgres`, max: 1 },
      { schema },
    ),
  });
  authRepository = new PostgresAuthRepository(db, schema);
  userRepository = new PostgresUserRepository(db);
  const { AuthService } = await import('../src/modules/auth/auth.service');
  auth = new AuthService(authRepository);
  users = new UserService(userRepository);
});

after(async () => {
  await db?.$disconnect();
  await server?.stop();
  await database?.close();
});

async function assertRevoked(session: { accessToken: string; refreshToken: string }) {
  assert.equal(await auth.authenticate(session.accessToken), null);
  assert.equal(await auth.refresh(session.refreshToken), null);
}

async function seedAdmin(email: string, password: string) {
  await userRepository.ensureDefaultAdmin({
    email,
    name: 'Admin',
    passwordHash: await hashPassword(password),
  });
}

test('seed creates an administrator and revokes all of its sessions on password reset', async () => {
  const email = 'seed-admin@example.test';
  await seedAdmin(email, originalPassword);

  const firstSession = await auth.login({ email, password: originalPassword });
  const secondSession = await auth.login({ email, password: originalPassword });
  assert.ok(firstSession && secondSession);
  assert.equal(firstSession.user.role, 'ADMIN');

  await seedAdmin(email, newPassword);
  await assertRevoked(firstSession);
  await assertRevoked(secondSession);
  assert.equal(await auth.login({ email, password: originalPassword }), null);
  const updated = await auth.login({ email, password: newPassword });
  assert.equal(updated?.user.id, firstSession.user.id);
  assert.equal(updated.user.role, 'ADMIN');
});

test('seed preserves the role, credentials and registered session of an existing member', async () => {
  const email = 'seed-member@example.test';
  const session = await auth.register({ email, name: 'Member', password: originalPassword });
  const beforeSeed = await authRepository.findAccountByEmail(email);

  await assert.rejects(seedAdmin(email, newPassword), /belongs to a non-admin account/);

  assert.deepEqual(await authRepository.findAccountByEmail(email), beforeSeed);
  assert.equal((await auth.authenticate(session.accessToken))?.role, 'USER');
  assert.ok(await auth.refresh(session.refreshToken));
});

test('own password changes revoke every session, but failed changes and name edits preserve them', async () => {
  const email = 'password-change@example.test';
  const first = await auth.register({ email, name: 'Member', password: originalPassword });
  const second = await auth.login({ email, password: originalPassword });
  assert.ok(second);
  const { id } = first.user;

  assert.equal(
    await users.updateOwnPassword(id, 'incorrect-password', { password: newPassword }),
    null,
  );
  await users.updateOwnProfile(id, { name: 'Updated member' });
  assert.equal((await auth.authenticate(first.accessToken))?.name, 'Updated member');
  assert.equal((await auth.authenticate(second.accessToken))?.id, id);

  assert.equal(
    (await users.updateOwnPassword(id, originalPassword, { password: newPassword }))?.id,
    id,
  );
  await assertRevoked(first);
  await assertRevoked(second);
  assert.equal(await auth.login({ email, password: originalPassword }), null);
  assert.equal((await auth.login({ email, password: newPassword }))?.user.id, id);
});

test('an administrator password reset revokes only the target account sessions', async () => {
  const email = 'password-reset@example.test';
  const target = await auth.register({ email, name: 'Target member', password: originalPassword });
  const other = await auth.register({
    email: 'password-reset-other@example.test',
    name: 'Other member',
    password: originalPassword,
  });

  await users.update(target.user.id, { password: newPassword });
  await assertRevoked(target);
  assert.equal((await auth.authenticate(other.accessToken))?.id, other.user.id);
  assert.equal(await auth.login({ email, password: originalPassword }), null);
  assert.equal((await auth.login({ email, password: newPassword }))?.user.id, target.user.id);
});

test('a reset rolls back the credential change if session revocation fails', async () => {
  const email = 'password-reset-rollback@example.test';
  const original = await auth.register({ email, name: 'Member', password: originalPassword });
  await db.$executeRaw`
    CREATE FUNCTION credential_tests.reject_session_delete() RETURNS trigger AS $$
    BEGIN
      RAISE EXCEPTION 'session revocation failed for test';
    END;
    $$ LANGUAGE plpgsql
  `;
  try {
    await db.$executeRaw`
      CREATE TRIGGER reject_session_delete BEFORE DELETE ON credential_tests."Session"
      FOR EACH ROW EXECUTE FUNCTION credential_tests.reject_session_delete()
    `;
    await assert.rejects(
      users.update(original.user.id, { password: newPassword }),
      /session revocation failed for test/,
    );
    assert.equal((await auth.authenticate(original.accessToken))?.id, original.user.id);
    assert.equal(
      (await auth.login({ email, password: originalPassword }))?.user.id,
      original.user.id,
    );
    assert.equal(await auth.login({ email, password: newPassword }), null);
  } finally {
    await db.$executeRaw`DROP FUNCTION credential_tests.reject_session_delete() CASCADE`;
  }
});

test('login refuses to issue a session when a reset follows credential verification', async (t) => {
  const email = 'password-reset-during-login@example.test';
  const registered = await auth.register({ email, name: 'Member', password: originalPassword });
  const persistSession = authRepository.createSession.bind(authRepository);
  const createSession = t.mock.method(
    authRepository,
    'createSession',
    async (...args: Parameters<PostgresAuthRepository['createSession']>) => {
      await users.update(registered.user.id, { password: newPassword });
      return persistSession(...args);
    },
  );

  assert.equal(await auth.login({ email, password: originalPassword }), null);
  assert.equal(createSession.mock.callCount(), 1);
  assert.equal(await db.session.count({ where: { userId: Number(registered.user.id) } }), 0);
});

test('PostgreSQL returns numeric HTTP user IDs and accepts them for profile writes', async (t) => {
  const { createApp } = await import('../src/app');
  const app = createApp({
    provider: 'postgres',
    auth: authRepository,
    users: userRepository,
    checkReadiness: async () => true,
    close: async () => undefined,
  });
  const httpServer = app.listen(0, '127.0.0.1');
  await once(httpServer, 'listening');
  t.after(
    () =>
      new Promise<void>((resolve, reject) => {
        httpServer.close((error) => (error ? reject(error) : resolve()));
      }),
  );
  const address = httpServer.address();
  assert.ok(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;
  function write(method: string, path: string, body: object, cookie?: string) {
    return fetch(`${origin}/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }) },
      body: JSON.stringify(body),
    });
  }
  function cookies(response: Response) {
    return response.headers
      .getSetCookie()
      .map((value) => value.split(';', 1)[0])
      .join('; ');
  }

  const email = 'numeric-profile@example.test';
  const password = originalPassword;
  const registered = await write('POST', '/auth/register', { email, password, name: 'Member' });
  assert.equal(registered.status, 201);
  const { user } = await registered.json();
  assert.equal(typeof user.id, 'number');

  const signedIn = await write('POST', '/auth/login', { email, password });
  assert.equal(signedIn.status, 200);
  assert.equal((await signedIn.json()).user.id, user.id);
  const memberCookie = cookies(signedIn);

  const profile = await fetch(`${origin}/api/auth/me`, { headers: { Cookie: memberCookie } });
  assert.equal(profile.status, 200);
  assert.equal((await profile.json()).user.id, user.id);
  const legacyProfile = await fetch(`${origin}/api/users/me`, {
    headers: { Cookie: memberCookie },
  });
  assert.equal(legacyProfile.status, 200);
  assert.equal((await legacyProfile.json()).user.id, user.id);

  const adminEmail = 'numeric-admin@example.test';
  await seedAdmin(adminEmail, originalPassword);
  const admin = await write('POST', '/auth/login', { email: adminEmail, password });
  assert.equal(admin.status, 200);
  const { user: administrator } = await admin.json();
  const adminCookie = cookies(admin);
  const list = await fetch(`${origin}/api/users`, { headers: { Cookie: adminCookie } });
  assert.equal(list.status, 200);
  assert.equal(
    (await list.json()).find((account: { email: string }) => account.email === email)?.id,
    user.id,
  );

  const adminPath = `/users/${administrator.id}`;
  assert.equal((await write('PATCH', adminPath, { name: 'Renamed' }, adminCookie)).status, 403);
  assert.equal(
    (await write('PATCH', adminPath, { password: newPassword }, adminCookie)).status,
    403,
  );
  assert.equal((await write('DELETE', adminPath, {}, adminCookie)).status, 403);
  const missingPath = '/users/2147483647';
  assert.equal((await write('PATCH', missingPath, { name: 'Renamed' }, adminCookie)).status, 404);
  assert.equal((await write('DELETE', missingPath, {}, adminCookie)).status, 404);

  const updated = await write(
    'PATCH',
    '/users/me',
    { accountId: user.id, name: 'Updated member' },
    memberCookie,
  );
  assert.equal(updated.status, 200);
  assert.equal((await updated.json()).id, user.id);

  const deleted = await write(
    'DELETE',
    '/users/me',
    { accountId: user.id, currentPassword: password },
    memberCookie,
  );
  assert.equal(deleted.status, 204);
  const afterDeletion = await fetch(`${origin}/api/auth/me`, { headers: { Cookie: memberCookie } });
  assert.equal(afterDeletion.status, 401);
});
