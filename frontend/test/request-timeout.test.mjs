import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AxiosError } from 'axios';
import { Axios, isRequestTimeout } from '../src/config/axios.ts';

function waitForDeadline(signal) {
  if (signal.aborted) throw signal.reason;
  return new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
}

test('ordinary admin requests have a finite default and honor a shorter timeout', async () => {
  const adapter = async (config) => ({
    data: null,
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  });
  const update = await Axios.patch('/users/1', { name: 'Updated name' }, { adapter });
  const deletion = await Axios.delete('/users/1', { adapter, timeout: 500 });

  assert.equal(update.config.timeout, 15_000);
  assert.equal(deletion.config.timeout, 500);
});

test('a stalled admin write rejects without retry and allows a fresh read of its outcome', async () => {
  const requests = [];
  let users = [{ id: 1, name: 'Original name' }];
  const config = {
    baseURL: 'https://example.test/api',
    adapter: 'fetch',
    timeout: 25,
    env: {
      // The stub consumes Axios's signal directly, without a synthetic Request clone.
      Request: null,
      async fetch(url, { method, signal }) {
        requests.push([method, new URL(url).pathname]);
        if (method === 'DELETE') {
          // The write succeeds on the server, but its response stalls.
          users = [];
          return waitForDeadline(signal);
        }
        return Response.json(users);
      },
    },
  };

  await assert.rejects(Axios.delete('/users/1', config), isRequestTimeout);
  assert.deepEqual(requests, [['DELETE', '/api/users/1']]);
  assert.deepEqual((await Axios.get('/users', config)).data, []);
  assert.deepEqual(requests, [
    ['DELETE', '/api/users/1'],
    ['GET', '/api/users'],
  ]);
});

test('a timed-out self-deletion releases its session lock', async (t) => {
  const navigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
  t.after(() => {
    if (navigator) Object.defineProperty(globalThis, 'navigator', navigator);
    else Reflect.deleteProperty(globalThis, 'navigator');
  });
  const requests = [];
  const config = {
    baseURL: 'https://example.test/api',
    adapter: 'fetch',
    timeout: 25,
    env: {
      Request: null,
      async fetch(url, { signal }) {
        const path = new URL(url).pathname;
        requests.push(path);
        if (path === '/api/users/me') return waitForDeadline(signal);
        return new Response(null, { status: 204 });
      },
    },
  };

  await assert.rejects(Axios.delete('/users/me', config), isRequestTimeout);
  assert.equal((await Axios.post('/auth/logout', undefined, config)).status, 204);
  assert.deepEqual(requests, ['/api/users/me', '/api/auth/logout']);
});

test('timeout detection handles browser adapters and preserves ordinary cancellation', () => {
  assert.equal(isRequestTimeout(new AxiosError('timeout', AxiosError.ECONNABORTED)), true);
  assert.equal(isRequestTimeout(new AxiosError('timeout', AxiosError.ETIMEDOUT)), true);
  assert.equal(isRequestTimeout(new AxiosError('cancelled', AxiosError.ERR_CANCELED)), false);
});
