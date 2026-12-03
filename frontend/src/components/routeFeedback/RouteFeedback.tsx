import { useRevalidator } from 'react-router';
import styles from './routeFeedback.module.scss';

export function RouteLoading() {
  return (
    <main className={styles.feedback} role="status">
      Loading…
    </main>
  );
}

export function RouteError() {
  const { revalidate, state } = useRevalidator();
  const retrying = state === 'loading';

  return (
    <section className={styles.feedback} aria-labelledby="load-error">
      <h1 id="load-error">Could not load this page</h1>
      <button type="button" disabled={retrying} onClick={() => void revalidate()}>
        {retrying ? 'Retrying…' : 'Try again'}
      </button>
    </section>
  );
}
