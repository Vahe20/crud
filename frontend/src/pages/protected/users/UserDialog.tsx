import { useEffect, useRef, useState, type FormEvent } from 'react';
import { PasswordField } from '../../../components/passwordField';
import { Axios, isRequestTimeout } from '../../../config/axios';
import type { User } from '../../../types/user';
import { getApiErrorMessage } from '../../../utils/getApiErrorMessage';
import styles from './usersPage.module.scss';

export type UserAction =
  { type: 'create' } | { type: 'edit'; user: User } | { type: 'delete'; user: User };

type UserDialogProps = {
  action: UserAction;
  onCancel: () => void;
  onComplete: (message: string) => void;
};

export function UserDialog({ action, onCancel, onComplete }: UserDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const title =
    action.type === 'delete' ? 'Delete user' : action.type === 'edit' ? 'Edit user' : 'Add user';
  const user = action.type === 'create' ? undefined : action.user;
  const [email, setEmail] = useState(user?.email ?? '');
  const normalizedEmail = email.trim().toLowerCase();
  const emailChanged = normalizedEmail !== user?.email.trim().toLowerCase();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    dialog.showModal();
    return () => dialog.close();
  }, []);

  function cancel() {
    if (pending) return;

    dialogRef.current?.close();
    onCancel();
  }

  function complete(message: string) {
    dialogRef.current?.close();
    onComplete(message);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const fields = new FormData(event.currentTarget);
    setPending(true);
    setError('');
    try {
      let message;
      if (action.type === 'delete') {
        await Axios.delete(`/users/${action.user.id}`);
        message = 'User deleted.';
      } else {
        const name = String(fields.get('name')).trim();
        const password = String(fields.get('password'));
        const role = fields.get('role') === 'ADMIN' ? 'ADMIN' : 'USER';
        if (name.length < 2) {
          setError('Enter a name with at least 2 characters.');
          setPending(false);
          return;
        }

        if (action.type === 'create') {
          await Axios.post('/users', { name, email: normalizedEmail, role, password });
          message = 'User added.';
        } else {
          const changes = {
            name: name === action.user.name ? undefined : name,
            email: emailChanged ? normalizedEmail : undefined,
            role: role === action.user.role ? undefined : role,
            password: password || undefined,
          };
          if (Object.values(changes).some((value) => value !== undefined)) {
            await Axios.patch(`/users/${action.user.id}`, changes);
            message = 'User updated.';
          } else {
            message = 'No changes to save.';
          }
        }
      }

      complete(message);
    } catch (requestError) {
      if (isRequestTimeout(requestError)) {
        complete(
          'The request timed out. The change may have been applied. Review the refreshed users list before trying again.',
        );
        return;
      }
      setError(
        getApiErrorMessage(requestError, 'Could not complete the request. Please try again.'),
      );
      setPending(false);
    }
  }

  const isDelete = action.type === 'delete';
  const submitLabel = isDelete ? 'Delete user' : 'Save user';
  const pendingLabel = isDelete ? 'Deleting…' : 'Saving…';

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      role={isDelete ? 'alertdialog' : undefined}
      aria-labelledby="user-dialog-title"
      aria-describedby={isDelete ? 'user-delete-description' : undefined}
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
    >
      <h2 id="user-dialog-title">{title}</h2>
      <form onSubmit={submit} aria-busy={pending}>
        {isDelete ? (
          <p id="user-delete-description">
            Permanently delete <strong>{action.user.name}</strong> ({action.user.email})?
          </p>
        ) : (
          <fieldset className={styles.fields} disabled={pending}>
            <label>
              Full name
              <input name="name" type="text" defaultValue={user?.name} required minLength={2} />
            </label>
            <label>
              Email address
              <input
                name="email"
                type={action.type === 'create' || emailChanged ? 'email' : 'text'}
                inputMode="email"
                maxLength={254}
                value={email}
                onChange={(event) => setEmail(event.currentTarget.value)}
                required
              />
            </label>
            <PasswordField
              label={action.type === 'edit' ? 'New password (optional)' : 'Password'}
              name="password"
              autoComplete="new-password"
              required={action.type === 'create'}
              minLength={8}
            />
            <label>
              Role
              <select name="role" defaultValue={user?.role ?? 'USER'}>
                <option value="USER">User</option>
                <option value="ADMIN">Administrator</option>
              </select>
            </label>
          </fieldset>
        )}
        <p className={styles.dialogError} role="alert">
          {error}
        </p>
        <div className={styles.dialogActions}>
          <button type="button" className={styles.action} disabled={pending} onClick={cancel}>
            Cancel
          </button>
          <button
            type="submit"
            className={isDelete ? styles.dangerButton : styles.primary}
            disabled={pending}
          >
            {pending ? pendingLabel : submitLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
