import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const frontend = fileURLToPath(new URL('../', import.meta.url));

async function createFixture(t, name) {
  const fixture = await mkdtemp(join(tmpdir(), `crud-${name}-`));
  t.after(() => rm(fixture, { recursive: true, force: true }));
  return fixture;
}

test(
  'npm run typecheck reports errors from both referenced projects',
  { timeout: 20_000 },
  async (t) => {
    const fixture = await createFixture(t, 'typecheck');
    await Promise.all([mkdir(join(fixture, 'src')), mkdir(join(fixture, 'node_modules'))]);
    await Promise.all([
      ...['package.json', 'tsconfig.json', 'tsconfig.app.json', 'tsconfig.node.json'].map((name) =>
        copyFile(join(frontend, name), join(fixture, name)),
      ),
      ...['.bin', '@types', 'typescript', 'vite'].map((name) =>
        symlink(
          join(frontend, 'node_modules', name),
          join(fixture, 'node_modules', name),
          'junction',
        ),
      ),
      writeFile(
        join(fixture, 'src', 'intentional-error.ts'),
        'export const app: number = "app";\n',
      ),
      writeFile(join(fixture, 'vite.config.ts'), 'export const config: number = "config";\n'),
    ]);

    const npm = process.env.npm_execpath;
    const command = npm ? process.execPath : process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const npmArgs = ['run', 'typecheck', '--', '--pretty', 'false'];
    const result = spawnSync(command, npm ? [npm, ...npmArgs] : npmArgs, {
      cwd: fixture,
      encoding: 'utf8',
      shell: !npm && process.platform === 'win32',
      timeout: 15_000,
    });
    if (result.error) throw result.error;

    const diagnostics = result.stdout + result.stderr;
    assert.ok(result.status > 0, diagnostics);
    assert.match(diagnostics, /src[/\\]intentional-error\.ts\(1,\d+\): error TS2322/);
    assert.match(diagnostics, /vite\.config\.ts\(1,\d+\): error TS2322/);
  },
);

test('Git ignores backend dependencies while keeping backend source available', async (t) => {
  const fixture = await createFixture(t, 'gitignore');
  await Promise.all([
    mkdir(join(fixture, 'backend', 'node_modules'), { recursive: true }),
    mkdir(join(fixture, 'backend', 'src'), { recursive: true }),
  ]);
  await Promise.all([
    copyFile(
      new URL('../../backend/.gitignore', import.meta.url),
      join(fixture, 'backend', '.gitignore'),
    ),
    writeFile(join(fixture, 'backend', 'node_modules', 'dependency.js'), ''),
    writeFile(join(fixture, 'backend', 'src', 'index.ts'), ''),
  ]);

  const isolatedEnvironment = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')),
  );
  function runGit(...args) {
    const result = spawnSync('git', ['-c', 'core.excludesFile=', ...args], {
      cwd: fixture,
      encoding: 'utf8',
      env: {
        ...isolatedEnvironment,
        GIT_CONFIG_GLOBAL: join(fixture, 'empty-git-config'),
        GIT_CONFIG_NOSYSTEM: '1',
      },
      timeout: 3000,
    });
    if (result.error) throw result.error;
    return result;
  }

  const init = runGit('init', '--quiet', '--template=');
  assert.equal(init.status, 0, init.stderr);
  const ignored = runGit('check-ignore', '--quiet', 'backend/node_modules/dependency.js');
  assert.equal(ignored.status, 0, ignored.stderr);
  const tracked = runGit('check-ignore', '--quiet', 'backend/src/index.ts');
  assert.equal(tracked.status, 1, tracked.stderr);
});
