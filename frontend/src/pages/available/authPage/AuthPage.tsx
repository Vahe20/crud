import { isAxiosError } from 'axios';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useLocation, useNavigate } from 'react-router';
import { PasswordField } from '../../../components/passwordField';
import { Axios } from '../../../config/axios';
import styles from './authPage.module.scss';

type AuthMode = 'login' | 'register';
type AuthFields = { email: string; password: string; name?: string };

export function AuthPage() {
  const [mode, setMode] = useState<AuthMode>('login');
  const navigate = useNavigate();
  const notice = (useLocation().state as { notice?: string } | null)?.notice;
  const isRegistering = mode === 'register';
  const serverError = 'root.server';
  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<AuthFields>({
    shouldUnregister: true,
  });

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    clearErrors(serverError);
  }

  async function submit({ name, email, password }: AuthFields) {
    try {
      const endpoint = isRegistering ? '/auth/register' : '/auth/login';
      await Axios.post(endpoint, { name, email, password });
      void navigate('/profile', { replace: true });
    } catch (error) {
      const message = isAxiosError<{ message?: string }>(error)
        ? error.response?.data?.message
        : undefined;
      setError(serverError, { message: message ?? 'Account access failed. Please try again.' });
    }
  }

  const title = isRegistering ? 'Create your account' : 'Sign in to CRUD';
  const submitLabel = isRegistering ? 'Create account' : 'Sign in';
  const pendingLabel = isRegistering ? 'Creating account…' : 'Signing in…';

  return (
    <main className={styles.page}>
      <title>{isRegistering ? 'Create account · CRUD' : 'Sign in · CRUD'}</title>
      <section className={styles.card} aria-labelledby="auth-title">
        <div className={styles.brand}>
          <span className={styles.mark} aria-hidden="true">
            C
          </span>
          crud
        </div>
        <h1 id="auth-title" className={styles.title}>
          {title}
        </h1>
        {notice && (
          <p className={styles.notice} role="status">
            {notice}
          </p>
        )}
        <div className={styles.mode} role="group" aria-label="Account access">
          <button
            type="button"
            aria-pressed={!isRegistering}
            disabled={isSubmitting}
            onClick={() => switchMode('login')}
          >
            Sign in
          </button>
          <button
            type="button"
            aria-pressed={isRegistering}
            disabled={isSubmitting}
            onClick={() => switchMode('register')}
          >
            Create account
          </button>
        </div>
        <form className={styles.form} onSubmit={handleSubmit(submit)} aria-busy={isSubmitting}>
          {isRegistering && (
            <label>
              Full name
              <input
                {...register('name')}
                autoComplete="name"
                minLength={2}
                placeholder="Alex Morgan"
                required
              />
            </label>
          )}
          <label>
            Email address
            <input
              {...register('email')}
              type={isRegistering ? 'email' : 'text'}
              inputMode="email"
              maxLength={isRegistering ? 254 : undefined}
              autoComplete={isRegistering ? 'email' : 'username'}
              placeholder="alex@company.com"
              required
            />
          </label>
          <PasswordField
            label="Password"
            {...register('password')}
            autoComplete={isRegistering ? 'new-password' : 'current-password'}
            minLength={8}
            required
          />
          <div className={styles.feedback} role="alert">
            {errors.root?.server?.message}
          </div>
          <button className={styles.submit} type="submit" disabled={isSubmitting}>
            {isSubmitting ? pendingLabel : submitLabel}
          </button>
        </form>
      </section>
    </main>
  );
}
