import { execFileSync } from 'node:child_process';
import { test } from 'node:test';

const postgresId = '42';
const mongoId = '507f1f77bcf86cd799439011';

for (const { provider, currentId, previousId } of [
  { provider: 'postgres', currentId: postgresId, previousId: mongoId },
  { provider: 'mongo', currentId: mongoId, previousId: postgresId },
]) {
  test(`${provider} only accepts session tokens for its own ID format`, () => {
    const script = `
      const assert = require('node:assert/strict');
      const jwt = require(process.argv[1]);
      const [currentId, previousId] = process.argv.slice(2);
      const expiresAt = new Date(Date.now() + 60_000);

      for (const [sign, verify] of [
        [jwt.signAccessToken, jwt.verifyAccessToken],
        [jwt.signRefreshToken, jwt.verifyRefreshToken],
      ]) {
        assert.equal(verify(sign(currentId, 'session', expiresAt, 'token')).userId, currentId);
        assert.throws(() => verify(sign(previousId, 'session', expiresAt, 'token')), {
          message: 'Invalid token subject',
        });
      }
    `;
    execFileSync(
      process.execPath,
      ['--import', 'tsx', '-e', script, require.resolve('../src/utils/jwt'), currentId, previousId],
      {
        env: {
          ...process.env,
          NODE_ENV: 'test',
          DB_PROVIDER: provider,
          JWT_ACCESS_SECRET: 'test-access-secret-'.repeat(4),
          JWT_REFRESH_SECRET: 'test-refresh-secret-'.repeat(4),
        },
      },
    );
  });
}
