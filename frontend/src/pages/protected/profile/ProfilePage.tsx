import { isAxiosError } from 'axios';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useNavigate, useOutletContext, useRevalidator } from 'react-router';
import { PasswordField } from '../../../components/passwordField';
import { Axios } from '../../../config/axios';
import type { User } from '../../../types/user';
import { getApiErrorMessage } from '../../../utils/getApiErrorMessage';
import { accountIdForApi } from '../../../utils/userApi';
import { DeleteAccount } from './DeleteAccount';
import styles from './profilePage.module.scss';

type ProfileFields = Pick<User, 'name' | 'email'> & {
  password: string;
  confirmPassword: string;
  currentPassword: string;
};

const emptyPasswordFields = { password: '', confirmPassword: '', currentPassword: '' };

export function ProfilePage() {
  const user = useOutletContext<User>();
  const [accountChangeMessage, setAccountChangeMessage] = useState('');

  return (
    <AccountProfile
      key={user.id}
      user={user}
      accountChangeMessage={accountChangeMessage}
      setAccountChangeMessage={setAccountChangeMessage}
    />
  );
}

type AccountProfileProps = {
  user: User;
  accountChangeMessage: string;
  setAccountChangeMessage: (message: string) => void;
};

function AccountProfile({
  user,
  accountChangeMessage,
  setAccountChangeMessage,
}: AccountProfileProps) {
  const { revalidate } = useRevalidator();
  const navigate = useNavigate();
  const [saved, setSaved] = useState(false);
  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    formState: { dirtyFields, errors, isDirty, isSubmitting },
  } = useForm<ProfileFields>({
    defaultValues: { name: user.name, email: user.email, ...emptyPasswordFields },
    shouldUnregister: true,
  });
  const newPassword = useWatch({ control, name: 'password' });

  const initials = user.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

  async function saveProfile({ name, email, password, currentPassword }: ProfileFields) {
    setSaved(false);
    setAccountChangeMessage('');

    try {
      const { data } = await Axios.patch<Pick<User, 'name' | 'email'>>('/users/me', {
        accountId: accountIdForApi(user.id),
        name: dirtyFields.name ? name : undefined,
        email: dirtyFields.email ? email : undefined,
        password: password || undefined,
        currentPassword: password ? currentPassword : undefined,
      });
      if (password) {
        // The server revokes every session on a password change, including this one.
        void navigate('/', {
          replace: true,
          state: { notice: 'Password changed. Please sign in again.' },
        });
        return;
      }

      reset({ name: data.name, email: data.email, ...emptyPasswordFields });
      setSaved(true);
      await revalidate();
    } catch (error) {
      const message = getApiErrorMessage(error, 'Could not save your profile. Please try again.');
      if (
        isAxiosError<{ code?: string }>(error) &&
        error.response?.status === 409 &&
        error.response.data?.code === 'ACCOUNT_CHANGED'
      ) {
        setAccountChangeMessage(message);
        await revalidate();
        return;
      }

      setError('root.server', { message });
    }
  }

  return (
    <section className={styles.page} aria-labelledby="profile-heading">
      <title>Profile · CRUD</title>
      <div className={styles.intro}>
        <h1 id="profile-heading">Profile</h1>
      </div>
      <div className={styles.card}>
        <div className={styles.identity}>
          <span className={styles.avatar} aria-hidden="true">
            {initials}
          </span>
          <div>
            <h2>{user.name}</h2>
            <p>{user.role === 'ADMIN' ? 'Administrator' : 'User'}</p>
          </div>
        </div>
        <form
          className={styles.form}
          onChange={() => {
            setSaved(false);
            setAccountChangeMessage('');
          }}
          onSubmit={handleSubmit(saveProfile)}
          aria-busy={isSubmitting}
        >
          <fieldset disabled={isSubmitting}>
            <label>
              Full name
              <input {...register('name')} autoComplete="name" minLength={2} required />
            </label>
            <label>
              Email address
              <input
                {...register('email')}
                type={dirtyFields.email ? 'email' : 'text'}
                inputMode="email"
                maxLength={254}
                autoComplete="email"
                required
              />
            </label>
            <PasswordField
              label="New password"
              {...register('password', { deps: 'confirmPassword' })}
              autoComplete="new-password"
              minLength={8}
              aria-describedby="profile-password-hint"
            >
              <small id="profile-password-hint">
                Leave blank to keep your current password. Use at least 8 characters for a new one.
                Changing your password signs you out on all devices.
              </small>
            </PasswordField>
            {newPassword && (
              <>
                <PasswordField
                  label="Confirm new password"
                  {...register('confirmPassword', {
                    required: 'Confirm your new password.',
                    validate: (value, fields) =>
                      value === fields.password || 'The new passwords do not match.',
                  })}
                  autoComplete="new-password"
                  aria-required="true"
                  aria-invalid={Boolean(errors.confirmPassword)}
                  aria-describedby={errors.confirmPassword ? 'profile-password-error' : undefined}
                >
                  {errors.confirmPassword && (
                    <small id="profile-password-error" className={styles.fieldError} role="alert">
                      {errors.confirmPassword.message}
                    </small>
                  )}
                </PasswordField>
                <PasswordField
                  label="Current password"
                  {...register('currentPassword')}
                  autoComplete="current-password"
                  required
                />
              </>
            )}
          </fieldset>
          <div className={styles.actions}>
            <div className={styles.feedback}>
              <p role="alert">{errors.root?.server?.message || accountChangeMessage}</p>
              <p role="status">{saved ? 'Profile saved.' : ''}</p>
            </div>
            <button className={styles.save} type="submit" disabled={!isDirty || isSubmitting}>
              {isSubmitting ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </form>
      </div>
      <DeleteAccount user={user} disabled={isSubmitting} />
    </section>
  );
}
