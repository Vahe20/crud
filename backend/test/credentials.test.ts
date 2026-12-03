import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { PrismaPg } from '@prisma/adapter-pg';
import { seedDefaultAdmin } from '../prisma/seed-admin';
import { PrismaClient } from '../src/generated/prisma/client';
import { AuthRepository } from '../src/modules/auth/auth.repository';
import type { AuthService } from '../src/modules/auth/auth.service';
import { UserRepository } from '../src/modules/users/user.repository';
import { UserService } from '../src/modules/users/user.service';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test@127.0.0.1:1/test';
process.env.JWT_ACCESS_SECRET = 'a'.repeat(64);
process.env.JWT_REFRESH_SECRET = 'b'.repeat(64);

const originalPassword = 'test-original-password';
const newPassword = 'test-replacement-password';
const schema = 'credential_tests';
let database: PGlite | undefined;
let server: PGLiteSocketServer | undefined;
let db: PrismaClient;
let authRepository: AuthRepository;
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
  authRepository = new AuthRepository(db, schema);
  const { AuthService } = await import('../src/modules/auth/auth.service');
  auth = new AuthService(authRepository);
  users = new UserService(new UserRepository(db));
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

test('seed creates an administrator and revokes all of its sessions on password reset', async () => {
  const email = 'seed-admin@example.test';
  const created = await seedDefaultAdmin(db, { email, name: 'Admin', password: originalPassword });
  assert.equal(created.role, 'ADMIN');

  const firstSession = await auth.login({ email, password: originalPassword });
  const secondSession = await auth.login({ email, password: originalPassword });
  assert.ok(firstSession && secondSession);

  const updated = await seedDefaultAdmin(db, { email, name: 'Admin', password: newPassword });
  assert.equal(updated.id, created.id);
  await assertRevoked(firstSession);
  await assertRevoked(secondSession);
  assert.equal(await auth.login({ email, password: originalPassword }), null);
  assert.equal((await auth.login({ email, password: newPassword }))?.user.role, 'ADMIN');
});

test('seed preserves the role, credentials and registered session of an existing member', async () => {
  const email = 'seed-member@example.test';
  const session = await auth.register({ email, name: 'Member', password: originalPassword });
  const beforeSeed = await authRepository.findAccountByEmail(email);

  await assert.rejects(
    seedDefaultAdmin(db, { email, name: 'Admin', password: newPassword }),
    /belongs to a non-admin account/,
  );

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
  await users.update(id, { name: 'Updated member' });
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
    async (...args: Parameters<AuthRepository['createSession']>) => {
      await users.update(registered.user.id, { password: newPassword });
      return persistSession(...args);
    },
  );

  assert.equal(await auth.login({ email, password: originalPassword }), null);
  assert.equal(createSession.mock.callCount(), 1);
  assert.equal(await db.session.count({ where: { userId: registered.user.id } }), 0);
});
