import { Link } from 'react-router';
import styles from './notFound.module.scss';

export function NotFound() {
  return (
    <main className={styles.page}>
      <title>Page not found · CRUD</title>
      <section className={styles.card} aria-labelledby="not-found-title">
        <p className={styles.code}>404</p>
        <h1 id="not-found-title">Page not found</h1>
        <p className={styles.message}>Check the address or return to the home page.</p>
        <Link to="/" className={styles.link}>
          Back to home
        </Link>
      </section>
    </main>
  );
}
