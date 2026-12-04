import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountIdForApi, normalizeUser } from '../src/utils/userApi.ts';

const profile = { name: 'Test User', email: 'test@example.test', role: 'USER' };

test('MongoDB ObjectIds remain strings even when they contain only digits', () => {
  for (const id of ['507f1f77bcf86cd799439011', '000000000000000000000001']) {
    assert.equal(normalizeUser({ ...profile, id }).id, id);
    assert.equal(accountIdForApi(id), id);
  }
});

test('PostgreSQL IDs normalize to strings in the UI and stay numeric in profile requests', () => {
  const id = Number.MAX_SAFE_INTEGER;
  const user = normalizeUser({ ...profile, id });
  assert.equal(user.id, String(id));
  assert.equal(accountIdForApi(user.id), id);
});
