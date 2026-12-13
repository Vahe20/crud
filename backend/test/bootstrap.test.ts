import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { access, cp, mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const exec = promisify(execFile);

test('first-time setup generates Prisma, deploys migrations and seeds from a clean copy', async (t) => {
  const backend = resolve(__dirname, '..');
  const fixture = await mkdtemp(join(tmpdir(), 'crud-bootstrap-'));
  t.after(() => rm(fixture, { recursive: true, force: true }));
  await Promise.all([
    ...['package.json', 'prisma', 'prisma7.config.ts'].map((entry) =>
      cp(join(backend, entry), join(fixture, entry), { recursive: true }),
    ),
    symlink(join(backend, 'node_modules'), join(fixture, 'node_modules'), 'junction'),
    cp(join(backend, 'src'), join(fixture, 'src'), {
      recursive: true,
      filter: (source) => source !== join(backend, 'src/generated'),
    }),
  ]);
  const generatedClient = join(fixture, 'src/generated/prisma/client.ts');
  await assert.rejects(access(generatedClient), { code: 'ENOENT' });

  const db = await PGlite.create();
  const server = new PGLiteSocketServer({ db, host: '127.0.0.1', port: 0, maxConnections: 4 });
  let started = false;
  try {
    await server.start();
    started = true;
    const env = {
      ...process.env,
      DATABASE_URL: `postgresql://test@${server.getServerConn()}/postgres?schema=public&sslmode=disable`,
      DB_PROVIDER: 'mongo',
      DEFAULT_ADMIN_EMAIL: '  BOOTSTRAP-ADMIN  ',
      DEFAULT_ADMIN_NAME: '  A  ',
      DEFAULT_ADMIN_PASSWORD: 'disposable-bootstrap-password',
      JWT_ACCESS_SECRET: undefined,
      JWT_REFRESH_SECRET: undefined,
      PRISMA_HIDE_UPDATE_MESSAGE: '1',
      npm_config_cache: fixture,
      npm_config_update_notifier: 'false',
    };
    // Use the npm that launched this test, so the scripts use the selected Node version.
    const npm = process.env.npm_execpath;
    const command = npm ? process.execPath : 'npm';
    const scriptPrefix = npm ? [npm, 'run'] : ['run'];
    const options = { cwd: fixture, env, timeout: 15_000 };

    await exec(command, [...scriptPrefix, 'prisma:generate'], options);
    await access(generatedClient);
    await exec(command, [...scriptPrefix, 'prisma:deploy'], options);
    await exec(command, [...scriptPrefix, 'prisma:seed'], options);

    const schema = await db.query<{ users: string; sessions: string }>(
      `SELECT to_regclass('public."User"')::text AS users,
              to_regclass('public."Session"')::text AS sessions`,
    );
    assert.deepEqual(schema.rows, [{ users: '"User"', sessions: '"Session"' }]);
    const seeded = await db.query(`SELECT email, name, role FROM "User"`);
    assert.deepEqual(seeded.rows, [{ email: 'bootstrap-admin', name: 'A', role: 'ADMIN' }]);
  } finally {
    if (started) await server.stop();
    await db.close();
  }
});
