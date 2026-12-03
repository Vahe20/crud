import { useState } from 'react';
import { Outlet, useLoaderData, useNavigate } from 'react-router';
import Header from '../../components/header';
import { Axios } from '../../config/axios';
import type { User } from '../../types/user';
import styles from './mainLayout.module.scss';

export const MainLayout = () => {
  const user = useLoaderData<User>();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState('');

  async function signOut() {
    setSigningOut(true);
    setError('');

    try {
      await Axios.post('/auth/logout');
      await navigate('/', { replace: true });
    } catch {
      setError('Could not sign out. Please try again.');
      setSigningOut(false);
    }
  }

  return (
    <div className={styles.layout}>
      <Header role={user.role} signingOut={signingOut} onSignOut={() => void signOut()} />
      <main>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <Outlet context={user} />
      </main>
    </div>
  );
};
