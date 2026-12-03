import { isAxiosError } from 'axios';

export function getApiErrorMessage(error: unknown, fallback: string) {
  if (!isAxiosError<{ message?: unknown }>(error)) return fallback;

  if (error.response?.status === 401) return 'Your session has expired. Please sign in again.';

  const message = error.response?.data?.message;
  return typeof message === 'string' && message ? message : fallback;
}
