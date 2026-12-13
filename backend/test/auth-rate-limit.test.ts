import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test, type TestContext } from 'node:test';
import cookieParser from 'cookie-parser';
import express from 'express';
import type { AuthService } from '../src/modules/auth/auth.service';

process.env.NODE_ENV = 'test';
process.env.DB_PROVIDER = 'postgres';
process.env.DATABASE_URL = 'postgresql://test@127.0.0.1:1/test';
process.env.JWT_ACCESS_SECRET = 'a'.repeat(64);
process.env.JWT_REFRESH_SECRET = 'b'.repeat(64);

const authRoutes = import('../src/modules/auth/auth.routes');
const credentials = { email: 'person@example.test', password: 'disposable-password' };
const user = {
  id: '1',
  name: 'Test user',
  email: credentials.email,
  role: 'USER' as const,
  createdAt: new Date(0),
  updatedAt: new Date(0),
};
const tokens = {
  accessToken: 'access',
  refreshToken: 'refresh',
  expiresAt: new Date('2099-01-01'),
};

async function startAuth(
  t: TestContext,
  limits: { client?: number; total?: number; account?: number },
) {
  const service = {
    login: t.mock.fn<AuthService['login']>(async () => ({ user, ...tokens })),
    register: t.mock.fn<AuthService['register']>(async () => ({ user, ...tokens })),
    refresh: t.mock.fn<AuthService['refresh']>(async () => tokens),
    logout: t.mock.fn<AuthService['logout']>(async () => undefined),
  };
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  const { createAuthRouter } = await authRoutes;
  app.use(
    '/api/auth',
    createAuthRouter(service as unknown as AuthService, (_req, _res, next) => next(), limits),
  );

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(
    () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  );
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = `http://127.0.0.1:${address.port}`;
  function authPost(path: string, body: object = {}) {
    return fetch(`${origin}/api/auth/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: 'refreshToken=refresh' },
      body: JSON.stringify(body),
    });
  }

  return { authPost, service };
}

test('the shared client throttle limits login and registration before the service and expires', async (t) => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const { authPost, service } = await startAuth(t, { client: 2 });
  const registration = { ...credentials, name: 'Test user' };

  const registered = await authPost('register', registration);
  assert.equal(registered.status, 201);
  assert.match(registered.headers.get('set-cookie') ?? '', /accessToken=/);
  assert.equal((await authPost('login', credentials)).status, 200);

  const throttled = await authPost('register', registration);
  assert.equal(throttled.status, 429);
  assert.deepEqual(await throttled.json(), {
    message: 'Too many authentication attempts. Please try again later.',
  });
  assert.ok(Number(throttled.headers.get('retry-after')) > 0);
  assert.match(throttled.headers.get('ratelimit') ?? '', /auth-client/);
  assert.equal(service.register.mock.callCount(), 1);
  assert.equal(service.login.mock.callCount(), 1);

  assert.equal((await authPost('refresh')).status, 204);
  assert.equal((await authPost('logout')).status, 204);
  assert.equal(service.refresh.mock.callCount(), 1);
  assert.equal(service.logout.mock.callCount(), 1);

  now += 15 * 60_000;
  assert.equal((await authPost('register', registration)).status, 201);
});

test('login counts unsuccessful attempts against the normalized account quota', async (t) => {
  const { authPost, service } = await startAuth(t, { account: 1 });
  service.login.mock.mockImplementationOnce(async () => null);

  assert.equal(
    (await authPost('login', { ...credentials, email: '  PERSON@example.test  ' })).status,
    401,
  );
  assert.deepEqual(service.login.mock.calls[0].arguments, [credentials]);
  const throttled = await authPost('login', credentials);
  assert.equal(throttled.status, 429);
  assert.match(throttled.headers.get('ratelimit') ?? '', /auth-account/);
  assert.equal(service.login.mock.callCount(), 1);

  assert.equal(
    (await authPost('login', { ...credentials, email: 'other@example.test' })).status,
    200,
  );
  assert.equal((await authPost('login', { password: credentials.password })).status, 400);
  assert.equal(service.login.mock.callCount(), 2);
});

test('the process-wide quota is shared by both password-processing routes', async (t) => {
  const { authPost, service } = await startAuth(t, { total: 1 });

  assert.equal((await authPost('login', credentials)).status, 200);
  const throttled = await authPost('register', { ...credentials, name: 'Test user' });
  assert.equal(throttled.status, 429);
  assert.match(throttled.headers.get('ratelimit-policy') ?? '', /auth-process/);
  assert.equal(service.register.mock.callCount(), 0);
});

test('successful logins and invalid requests do not spend the account failure quota', async (t) => {
  const { authPost, service } = await startAuth(t, { account: 1 });

  assert.equal((await authPost('login', credentials)).status, 200);
  assert.equal((await authPost('login', { email: credentials.email })).status, 400);
  assert.equal((await authPost('login', credentials)).status, 200);
  assert.equal(service.login.mock.callCount(), 2);
});
