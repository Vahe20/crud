import { Link, NavLink } from 'react-router';
import type { UserRole } from '../../types/user';
import styles from './header.module.scss';

type HeaderProps = {
  role: UserRole;
  signingOut: boolean;
  onSignOut: () => void;
};

export function Header({ role, signingOut, onSignOut }: HeaderProps) {
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link to="/profile" className={styles.brand}>
          <span className={styles.mark} aria-hidden="true">
            C
          </span>
          crud
        </Link>
        <nav className={styles.nav} aria-label="Main navigation">
          <NavLink to="/profile" end className={styles.link}>
            Profile
          </NavLink>
          {role === 'ADMIN' && (
            <NavLink to="/users" end className={styles.link}>
              Users
            </NavLink>
          )}
        </nav>
        <button type="button" className={styles.signOut} onClick={onSignOut} disabled={signingOut}>
          {signingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
    </header>
  );
}
