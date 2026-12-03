import axios, { AxiosError, CanceledError, type InternalAxiosRequestConfig } from 'axios';

type SessionRequest = InternalAxiosRequestConfig & {
  accountVersion?: number;
  refreshVersion?: number;
  retried?: boolean;
};

const accountEndpoints = new Set(['/auth/login', '/auth/register', '/auth/logout']);
const refreshEndpoint = '/auth/refresh';
const sessionLock = 'crud-session-refresh';
const requestTimeout = 15_000;
let accountVersion = 0;
let refreshVersion = 0;
let refreshRequest: Promise<unknown> | undefined;
let localSessionQueue = Promise.resolve();

export const Axios = axios.create({
  baseURL: '/api',
  timeout: requestTimeout,
  withCredentials: true,
});

export function isRequestTimeout(error: unknown) {
  return axios.isAxiosError(error) && (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT');
}

function isAccountDeletion(config: InternalAxiosRequestConfig) {
  return config.method === 'delete' && config.url === '/users/me';
}

function acquireSessionLock<T>(signal: AbortSignal, send: () => Promise<T>) {
  const locks = globalThis.navigator?.locks;
  if (locks) return locks.request(sessionLock, { signal }, send);

  const response = localSessionQueue.then(send);
  localSessionQueue = response.then(
    () => undefined,
    () => undefined,
  );

  // Let the caller time out while the actual queue still waits for the active request.
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
    void response.then(resolve, reject).then(() => signal.removeEventListener('abort', abort));
  });
}

async function withSessionLock<T>(request: InternalAxiosRequestConfig, send: () => Promise<T>) {
  const timeout = request.timeout ?? requestTimeout;
  const deadline = performance.now() + timeout;
  const waiting = new AbortController();
  const timeoutError = () => new AxiosError('Request timed out.', AxiosError.ETIMEDOUT, request);
  const cancel = () => waiting.abort(new CanceledError(undefined, request));
  const timer = setTimeout(() => waiting.abort(timeoutError()), timeout);

  function stopWaiting() {
    clearTimeout(timer);
    request.signal?.removeEventListener?.('abort', cancel);
    request.cancelToken?.unsubscribe(cancel);
  }

  try {
    request.signal?.addEventListener?.('abort', cancel, { once: true });
    if (request.signal?.aborted) cancel();
    request.cancelToken?.subscribe(cancel);
    waiting.signal.throwIfAborted();

    return await acquireSessionLock(waiting.signal, async () => {
      waiting.signal.throwIfAborted();
      stopWaiting();
      const remaining = Math.ceil(deadline - performance.now());
      if (remaining <= 0) throw timeoutError();

      request.timeout = remaining;
      try {
        return await send();
      } finally {
        // A 401 retry uses the caller's original budget for its new request.
        request.timeout = timeout;
      }
    });
  } catch (error) {
    waiting.signal.throwIfAborted();
    throw error;
  } finally {
    stopWaiting();
  }
}

Axios.interceptors.request.use((config: SessionRequest) => {
  config.accountVersion = accountVersion;
  config.refreshVersion = refreshVersion;
  if (!config.timeout || !Number.isFinite(config.timeout) || config.timeout < 0) {
    config.timeout = requestTimeout;
  }

  const url = config.url ?? '';
  const changesAccount = accountEndpoints.has(url) || isAccountDeletion(config);
  if (changesAccount || url === refreshEndpoint) {
    const originalAdapter = config.adapter;
    const adapter = axios.getAdapter(originalAdapter, config);
    config.adapter = (request) => {
      // Retried requests acquire the lock again with the original adapter.
      request.adapter = originalAdapter;
      return withSessionLock(request, async () => {
        const response = await adapter(request);
        if (changesAccount) accountVersion += 1;
        else refreshVersion += 1;
        return response;
      });
    };
  }

  return config;
});

Axios.interceptors.response.use(undefined, async (error: unknown) => {
  if (!axios.isAxiosError(error)) throw error;
  const config: SessionRequest | undefined = error.config;

  if (
    error.response?.status !== 401 ||
    !config ||
    config.retried ||
    config.accountVersion !== accountVersion ||
    config.url === refreshEndpoint ||
    accountEndpoints.has(config.url ?? '')
  ) {
    throw error;
  }

  config.retried = true;
  if (refreshRequest) {
    await refreshRequest;
  } else if (config.refreshVersion === refreshVersion) {
    refreshRequest = Axios.post(refreshEndpoint);
    try {
      await refreshRequest;
    } finally {
      refreshRequest = undefined;
    }
  }

  if (config.accountVersion !== accountVersion) throw error;
  return Axios.request(config);
});
