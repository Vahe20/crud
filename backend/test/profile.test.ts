import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import type { Request, Response } from 'express';
import type { UserService } from '../src/modules/users/user.service';

process.env.NODE_ENV = 'test';
process.env.DB_PROVIDER = 'postgres';
process.env.DATABASE_URL = 'postgresql://test@127.0.0.1:1/test';
process.env.JWT_ACCESS_SECRET = 'a'.repeat(64);
process.env.JWT_REFRESH_SECRET = 'b'.repeat(64);

const controller = import('../src/modules/users/user.controller');

async function updateProfile(t: TestContext, authenticatedId: number, body: unknown) {
  const user = {
    id: String(authenticatedId),
    name: 'Updated name',
    email: 'account@example.test',
    role: 'USER' as const,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };
  const service = {
    updateOwnProfile: t.mock.fn<UserService['updateOwnProfile']>(async () => user),
    updateOwnPassword: t.mock.fn<UserService['updateOwnPassword']>(async () => user),
  };
  let status = 200;
  let responseBody: unknown;
  const response = {
    locals: { user: { id: user.id } },
    status(code: number) {
      status = code;
      return this;
    },
    json(value: unknown) {
      responseBody = value;
      return this;
    },
  };
  const { createUserController } = await controller;
  const { updateMe } = createUserController(service as unknown as UserService);
  await updateMe({ body } as Request, response as unknown as Response, (error?: unknown) => {
    throw error;
  });

  return { service, status, responseBody };
}

test('profile save rejects the original form after authentication changes accounts', async (t) => {
  const { service, status, responseBody } = await updateProfile(t, 2, {
    accountId: 1,
    name: 'Updated name',
    email: 'account@example.test',
  });

  assert.equal(status, 409);
  assert.equal((responseBody as { code: string }).code, 'ACCOUNT_CHANGED');
  assert.equal(service.updateOwnProfile.mock.callCount(), 0);
  assert.equal(service.updateOwnPassword.mock.callCount(), 0);
});

test('profile password change rejects a form from a previous account before checking the password', async (t) => {
  const { service, status } = await updateProfile(t, 2, {
    accountId: 1,
    password: 'different-password',
    currentPassword: 'original-password',
  });

  assert.equal(status, 409);
  assert.equal(service.updateOwnProfile.mock.callCount(), 0);
  assert.equal(service.updateOwnPassword.mock.callCount(), 0);
});

test('profile save requires the account ID', async (t) => {
  const { service, status } = await updateProfile(t, 1, { name: 'Updated name' });

  assert.equal(status, 400);
  assert.equal(service.updateOwnProfile.mock.callCount(), 0);
  assert.equal(service.updateOwnPassword.mock.callCount(), 0);
});

test('profile save updates the authenticated account when the form account matches', async (t) => {
  const { service, status, responseBody } = await updateProfile(t, 1, {
    accountId: 1,
    name: 'Updated name',
  });

  assert.equal(status, 200);
  assert.equal(service.updateOwnProfile.mock.callCount(), 1);
  assert.deepEqual(service.updateOwnProfile.mock.calls[0].arguments, [
    '1',
    { name: 'Updated name' },
  ]);
  assert.equal(service.updateOwnPassword.mock.callCount(), 0);
  assert.equal((responseBody as { id: number }).id, 1);
});

test('profile save allows a password change for the matching account', async (t) => {
  const { service, status } = await updateProfile(t, 1, {
    accountId: 1,
    name: 'Updated name',
    password: 'different-password',
    currentPassword: 'original-password',
  });

  assert.equal(status, 200);
  assert.equal(service.updateOwnProfile.mock.callCount(), 0);
  assert.equal(service.updateOwnPassword.mock.callCount(), 1);
  assert.deepEqual(service.updateOwnPassword.mock.calls[0].arguments, [
    '1',
    'original-password',
    {
      name: 'Updated name',
      password: 'different-password',
    },
  ]);
});
