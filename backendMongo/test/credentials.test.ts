import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { AuthRepository } from '../src/modules/auth/auth.repository';
import type { AuthService } from '../src/modules/auth/auth.service';
import { DuplicateEmailError, UserRepository } from '../src/modules/users/user.repository';
import { UserService } from '../src/modules/users/user.service';
import { hashPassword } from '../src/utils/password';
import { openTestDatabase } from './mongo-fixture';

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'a'.repeat(64);
process.env.JWT_REFRESH_SECRET = 'b'.repeat(64);

const originalPassword = 'test-original-password';
const newPassword = 'test-replacement-password';
let authRepository: AuthRepository;
let auth: AuthService;
let users: UserService;
let userRepository: UserRepository;

beforeEach(async (t) => {
  assert.ok('after' in t);
  const { database } = await openTestDatabase(t);
  userRepository = new UserRepository(database.users);
  authRepository = new AuthRepository(database.users, userRepository);
  const { AuthService } = await import('../src/modules/auth/auth.service');
  auth = new AuthService(authRepository);
  users = new UserService(userRepository);
});

async function assertRevoked(session: { accessToken: string; refreshToken: string }) {
  assert.equal(await auth.authenticate(session.accessToken), null);
  assert.equal(await auth.refresh(session.refreshToken), null);
}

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

test('duplicate email rejects the whole password and profile change', async () => {
  const email = 'password-conflict@example.test';
  const takenEmail = 'already-registered@example.test';
  const original = await auth.register({ email, name: 'Member', password: originalPassword });
  await auth.register({ email: takenEmail, name: 'Other member', password: originalPassword });

  await assert.rejects(
    users.update(original.user.id, { email: takenEmail, password: newPassword }),
    DuplicateEmailError,
  );
  assert.equal((await auth.authenticate(original.accessToken))?.email, email);
  assert.equal(
    (await auth.login({ email, password: originalPassword }))?.user.id,
    original.user.id,
  );
  assert.equal(await auth.login({ email, password: newPassword }), null);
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
  await assertRevoked(registered);
});

test('concurrent refresh requests can rotate a token only once', async () => {
  const session = await auth.register({
    email: 'refresh@example.test',
    name: 'Member',
    password: originalPassword,
  });
  const results = await Promise.all([
    auth.refresh(session.refreshToken),
    auth.refresh(session.refreshToken),
  ]);

  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(await auth.refresh(session.refreshToken), null);
});

test('account deletion requires the current password and revokes its sessions', async () => {
  const email = 'deleted@example.test';
  const session = await auth.register({ email, name: 'Member', password: originalPassword });
  const { id } = session.user;
  assert.equal(await users.deleteOwnAccount(id, newPassword), false);
  assert.equal((await auth.authenticate(session.accessToken))?.id, id);
  assert.equal(await users.deleteOwnAccount(id, originalPassword), true);
  await assertRevoked(session);
  assert.equal(await auth.login({ email, password: originalPassword }), null);
});

test('seed creates an administrator and revokes all of its sessions on password reset', async () => {
  const email = 'seed-admin@example.test';
  const seed = async (password: string) =>
    userRepository.ensureDefaultAdmin({
      email,
      name: 'Admin',
      passwordHash: await hashPassword(password),
    });
  await seed(originalPassword);

  const firstSession = await auth.login({ email, password: originalPassword });
  const secondSession = await auth.login({ email, password: originalPassword });
  assert.ok(firstSession && secondSession);
  assert.equal(firstSession.user.role, 'ADMIN');

  await seed(newPassword);
  await assertRevoked(firstSession);
  await assertRevoked(secondSession);
  assert.equal(await auth.login({ email, password: originalPassword }), null);
  assert.equal((await auth.login({ email, password: newPassword }))?.user.role, 'ADMIN');
});

test('seed preserves the role, credentials and session of an existing member', async () => {
  const email = 'seed-member@example.test';
  const session = await auth.register({ email, name: 'Member', password: originalPassword });

  await assert.rejects(
    userRepository.ensureDefaultAdmin({
      email,
      name: 'Admin',
      passwordHash: await hashPassword(newPassword),
    }),
    /belongs to a non-admin account/,
  );

  assert.equal((await auth.authenticate(session.accessToken))?.role, 'USER');
  assert.ok(await auth.refresh(session.refreshToken));
  assert.ok(await auth.login({ email, password: originalPassword }));
  assert.equal(await auth.login({ email, password: newPassword }), null);
});
