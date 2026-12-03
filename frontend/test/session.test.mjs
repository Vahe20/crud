import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { AxiosError } from 'axios';

function setBrowserLocks(t, locks) {
  const navigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks } });
  t.after(() => {
    if (navigator) Object.defineProperty(globalThis, 'navigator', navigator);
    else Reflect.deleteProperty(globalThis, 'navigator');
  });
}

function createBrowserLocks() {
  const pending = new Map();
  const names = [];
  return {
    names,
    request(name, { signal }, callback) {
      names.push(name);
      const abort = Promise.withResolvers();
      const onAbort = () => abort.reject(signal.reason);
      signal.addEventListener('abort', onAbort, { once: true });
      const result = (pending.get(name) ?? Promise.resolve()).then(() => {
        signal.removeEventListener('abort', onAbort);
        signal.throwIfAborted();
        return callback();
      });
      pending.set(
        name,
        result.catch(() => {}),
      );
      return Promise.race([result, abort.promise]);
    },
  };
}

async function openTab(id) {
  const { Axios } = await import(`../src/config/axios.ts?tab=${id}`);
  return Axios;
}

function response(config, status = 200) {
  return { config, status, statusText: String(status), data: null, headers: {} };
}

function unauthorized(config) {
  return new AxiosError(
    'Unauthorized',
    'ERR_BAD_REQUEST',
    config,
    undefined,
    response(config, 401),
  );
}

test('account actions in another tab wait for an in-flight refresh', async (t) => {
  const actions = [
    ['post', '/auth/login', 'new account'],
    ['post', '/auth/register', 'registered account'],
    ['post', '/auth/logout', null],
    ['delete', '/users/me', null],
  ];

  for (const [method, url, account] of actions) {
    await t.test(`${method} ${url}`, async (t) => {
      const locks = createBrowserLocks();
      setBrowserLocks(t, locks);
      const first = await openTab(`refresh-${url}`);
      const second = await openTab(`account-${url}`);
      const started = Promise.withResolvers();
      const finish = Promise.withResolvers();
      let cookie = 'original account';
      let requests = 0;
      let actionStarted = false;

      first.defaults.adapter = async (config) => {
        if (config.url === '/auth/refresh') {
          started.resolve();
          await finish.promise;
          cookie = 'refreshed original account';
        } else if (++requests === 1) {
          throw unauthorized(config);
        }
        return response(config);
      };
      second.defaults.adapter = async (config) => {
        actionStarted = true;
        cookie = account;
        return response(config);
      };

      const read = first.get('/auth/me');
      await started.promise;
      const action = second.request({ method, url });
      await setImmediate();
      const waitedForRefresh = !actionStarted;
      finish.resolve();
      await Promise.all([read, action]);

      assert.equal(waitedForRefresh, true);
      assert.equal(cookie, account);
      assert.equal(locks.names.length, 2);
      assert.equal(new Set(locks.names).size, 1);
    });
  }
});

test('self deletion releases the lock before refresh and reacquires it when retried', async (t) => {
  const locks = createBrowserLocks();
  setBrowserLocks(t, locks);
  const tab = await openTab('delete-retry');
  const requests = [];
  tab.defaults.adapter = async (config) => {
    requests.push(config.url);
    if (requests.length === 1) throw unauthorized(config);
    return response(config, 204);
  };

  const result = await tab.delete('/users/me');

  assert.equal(result.status, 204);
  assert.deepEqual(requests, ['/users/me', '/auth/refresh', '/users/me']);
  assert.equal(locks.names.length, 3);
  assert.equal(new Set(locks.names).size, 1);
});

test('without Web Locks, this tab releases its queue after a failed refresh', async (t) => {
  setBrowserLocks(t, undefined);
  const tab = await openTab('fallback');
  const started = Promise.withResolvers();
  const finish = Promise.withResolvers();
  let loginStarted = false;
  tab.defaults.adapter = async (config) => {
    if (config.url === '/auth/refresh') {
      started.resolve();
      await finish.promise;
      throw unauthorized(config);
    }

    loginStarted = true;
    return response(config);
  };

  const refresh = assert.rejects(tab.post('/auth/refresh'), { message: 'Unauthorized' });
  await started.promise;
  const login = tab.post('/auth/login');
  await setImmediate();
  const waitedForRefresh = !loginStarted;
  finish.resolve();
  await Promise.all([refresh, login]);

  assert.equal(waitedForRefresh, true);
  assert.equal(loginStarted, true);
});

test('session requests have a transport deadline and honor a shorter override', async (t) => {
  setBrowserLocks(t, createBrowserLocks());
  const tab = await openTab('deadline');
  tab.defaults.adapter = async (config) => response(config);

  const refresh = await tab.post('/auth/refresh');
  const login = await tab.post('/auth/login', {}, { timeout: 1_000 });

  assert.ok(refresh.config.timeout > 0);
  assert.equal(login.config.timeout, 1_000);
});

test('queued session requests expire or cancel without reaching transport', async (t) => {
  for (const mode of ['Web Locks', 'local queue']) {
    await t.test(mode, async (t) => {
      const locks = mode === 'Web Locks' ? createBrowserLocks() : undefined;
      setBrowserLocks(t, locks);
      const holder = await openTab(`holder-${mode}`);
      const tab = locks ? await openTab('waiting-web-lock') : holder;
      const started = Promise.withResolvers();
      const release = Promise.withResolvers();
      const requests = [];
      const adapter = async (config) => {
        requests.push(config.url);
        if (config.url === '/auth/refresh') {
          started.resolve();
          await release.promise;
        }
        return response(config);
      };
      holder.defaults.adapter = tab.defaults.adapter = adapter;

      const holding = holder.post('/auth/refresh');
      try {
        await started.promise;
        await assert.rejects(tab.delete('/users/me', { timeout: 25 }), { code: 'ETIMEDOUT' });

        const controller = new AbortController();
        const waiting = assert.rejects(tab.post('/auth/login', {}, { signal: controller.signal }), {
          code: 'ERR_CANCELED',
        });
        await setImmediate();
        controller.abort();
        await waiting;
        assert.deepEqual(requests, ['/auth/refresh']);
      } finally {
        release.resolve();
        await holding;
      }

      await tab.post('/auth/logout');
      assert.deepEqual(requests, ['/auth/refresh', '/auth/logout']);
    });
  }
});
