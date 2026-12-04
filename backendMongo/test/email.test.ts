import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loginSchema, registerSchema } from '../src/modules/auth/auth.schema';
import {
  createUserSchema,
  updateProfileSchema,
  updateUserSchema,
} from '../src/modules/users/user.schema';

const name = 'Example User';
const password = 'example-password';
const accountId = '507f1f77bcf86cd799439011';
const emailWrites = {
  registration: (email: string) => registerSchema.safeParse({ name, email, password }),
  'admin creation': (email: string) => createUserSchema.safeParse({ name, email, password }),
  'admin edit': (email: string) => updateUserSchema.safeParse({ email }),
  'profile edit': (email: string) => updateProfileSchema.safeParse({ accountId, email }),
};

for (const [write, parse] of Object.entries(emailWrites)) {
  test(`${write} stores a trimmed lowercase address`, () => {
    const result = parse('  Example@Example.test  ');
    assert.ok(result.success);
    assert.equal(result.data.email, 'example@example.test');
  });

  test(`${write} rejects missing, malformed and oversized addresses`, () => {
    const tooLong = `${'u'.repeat(64)}@${`${'d'.repeat(63)}.`.repeat(3)}test`;
    assert.equal(parse('   ').success, false);
    assert.equal(parse('nickname').success, false);
    assert.equal(parse('user@').success, false);
    const result = parse(tooLong);
    assert.equal(result.success, false);
    assert.ok(result.error.issues.some((issue) => issue.code === 'too_big'));
  });
}

test('sign-in accepts a legacy identifier so the account owner can correct it', () => {
  assert.deepEqual(loginSchema.parse({ email: '  LegacyName  ', password }), {
    email: 'legacyname',
    password,
  });
});

test('existing accounts can change name or password without resubmitting a legacy email', () => {
  assert.deepEqual(updateUserSchema.parse({ name, password }), { name, password });
  assert.deepEqual(updateProfileSchema.parse({ accountId, name, password }), {
    accountId,
    name,
    password,
  });
});
