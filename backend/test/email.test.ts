import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { loginSchema, registerSchema } from '../src/modules/auth/auth.schema';

process.env.DB_PROVIDER = 'postgres';
let userSchemas: typeof import('../src/modules/users/user.schema');
before(async () => {
  userSchemas = await import('../src/modules/users/user.schema');
});

const name = 'Example User';
const password = 'example-password';
const emailWrites = {
  registration: (email: string) => registerSchema.safeParse({ name, email, password }),
  'admin creation': (email: string) =>
    userSchemas.createUserSchema.safeParse({ name, email, password }),
  'admin edit': (email: string) => userSchemas.updateUserSchema.safeParse({ email }),
  'profile edit': (email: string) =>
    userSchemas.updateProfileSchema.safeParse({ accountId: 1, email }),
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
  const { updateUserSchema, updateProfileSchema } = userSchemas;
  assert.deepEqual(updateUserSchema.parse({ name, password }), { name, password });
  assert.deepEqual(updateProfileSchema.parse({ accountId: 1, name, password }), {
    accountId: '1',
    name,
    password,
  });
});
