import type { AuthRepository } from './auth.repository';

const cleanupInterval = 60_000;
const cleanupBatchSize = 1000;

export function startSessionCleanup(auth: Pick<AuthRepository, 'deleteExpiredSessions'>) {
  let stopped = false;
  let timer = schedule(0);

  function schedule(delay: number) {
    return setTimeout(() => void cleanExpiredSessions(), delay).unref();
  }

  async function cleanExpiredSessions() {
    try {
      await auth.deleteExpiredSessions(new Date(), cleanupBatchSize);
    } catch {
      console.warn('Could not clean up expired sessions. Will retry on the next pass.');
    } finally {
      if (!stopped) timer = schedule(cleanupInterval);
    }
  }

  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
