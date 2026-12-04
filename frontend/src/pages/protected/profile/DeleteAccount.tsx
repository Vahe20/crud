import { useRef, useState, type FormEvent } from 'react';
import { useNavigate, useRevalidator } from 'react-router';
import { PasswordField } from '../../../components/passwordField';
import { Axios, isRequestTimeout } from '../../../config/axios';
import type { User } from '../../../types/user';
import { getApiErrorMessage } from '../../../utils/getApiErrorMessage';
import { accountIdForApi } from '../../../utils/userApi';
import styles from './profilePage.module.scss';

type DeleteAccountProps = { user: User; disabled: boolean };

export function DeleteAccount({ user, disabled }: DeleteAccountProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  const { revalidate } = useRevalidator();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  function openConfirmation() {
    setError('');
    setNotice('');
    dialog.current?.showModal();
    cancelButton.current?.focus();
  }

  async function deleteAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const form = event.currentTarget;
    const currentPassword = new FormData(form).get('currentPassword');
    if (typeof currentPassword !== 'string' || !currentPassword) return;

    setPending(true);
    setError('');

    try {
      await Axios.delete('/users/me', {
        data: { accountId: accountIdForApi(user.id), currentPassword },
      });
      dialog.current?.close();
      await navigate('/', { replace: true });
    } catch (requestError) {
      form.reset();
      if (isRequestTimeout(requestError)) {
        dialog.current?.close();
        setNotice('The request timed out. Deletion may have completed. Checking your session…');
        try {
          await revalidate();
          setNotice(
            'The request timed out. Your account is still accessible. Check it before trying again.',
          );
        } finally {
          setPending(false);
        }
        return;
      }
      setError(
        getApiErrorMessage(requestError, 'Could not delete your account. Please try again.'),
      );
      setPending(false);
    }
  }

  return (
    <section className={styles.deleteSection} aria-labelledby="delete-account-heading">
      <div>
        <h2 id="delete-account-heading">Delete account</h2>
        <p>Permanently delete your account and sign out on all devices.</p>
        <p role="status">{notice}</p>
      </div>
      <button
        type="button"
        className={styles.deleteTrigger}
        onClick={openConfirmation}
        disabled={disabled || pending}
      >
        Delete account
      </button>
      <dialog
        ref={dialog}
        role="alertdialog"
        aria-labelledby="delete-account-title"
        aria-describedby="delete-account-description"
        className={styles.deleteDialog}
        onCancel={(event) => {
          if (pending) event.preventDefault();
        }}
        onClose={(event) => event.currentTarget.querySelector('form')?.reset()}
      >
        <h2 id="delete-account-title">Delete your account?</h2>
        <p id="delete-account-description">
          The account <strong>{user.email}</strong> will be permanently deleted.
        </p>
        <form onSubmit={deleteAccount} aria-busy={pending}>
          <PasswordField
            label="Current password"
            name="currentPassword"
            autoComplete="current-password"
            required
            disabled={pending}
          />
          <p className={styles.deleteError} role="alert">
            {error}
          </p>
          <div className={styles.deleteActions}>
            <button
              type="button"
              ref={cancelButton}
              className={styles.cancelDelete}
              disabled={pending}
              onClick={() => dialog.current?.close()}
            >
              Cancel
            </button>
            <button type="submit" className={styles.confirmDelete} disabled={pending}>
              {pending ? 'Deleting…' : 'Delete account'}
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
