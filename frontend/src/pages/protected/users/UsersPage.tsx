import { useRef, useState } from 'react';
import { Link, useLoaderData, useOutletContext, useRevalidator } from 'react-router';
import type { User } from '../../../types/user';
import { UserDialog, type UserAction } from './UserDialog';
import styles from './usersPage.module.scss';

export function UsersPage() {
  const users = useLoaderData<User[]>();
  const currentUser = useOutletContext<User>();
  const { revalidate, state } = useRevalidator();
  const heading = useRef<HTMLHeadingElement>(null);
  const [action, setAction] = useState<UserAction | null>(null);
  const [notice, setNotice] = useState('');
  const refreshing = state === 'loading';

  function openDialog(nextAction: UserAction) {
    setNotice('');
    setAction(nextAction);
  }

  function completeAction(message: string) {
    setAction(null);
    setNotice(message);
    if (action?.type === 'delete') heading.current?.focus();
    void revalidate();
  }

  return (
    <section className={styles.page} aria-labelledby="users-heading">
      <title>Users · CRUD</title>
      <div className={styles.intro}>
        <h1 id="users-heading" ref={heading} tabIndex={-1}>
          Users
        </h1>
        <button
          type="button"
          className={styles.primary}
          onClick={() => openDialog({ type: 'create' })}
          disabled={refreshing}
        >
          Add user
        </button>
      </div>
      <p className={styles.notice} role="status">
        {notice}
      </p>
      <div className={styles.panel} aria-busy={refreshing}>
        {users.length === 0 ? (
          <p className={styles.empty}>No users found.</p>
        ) : (
          <table className={styles.table} aria-labelledby="users-heading">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Role</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td>
                    <strong>{user.name}</strong>
                    <span>{user.email}</span>
                  </td>
                  <td>
                    <span className={user.role === 'ADMIN' ? styles.admin : styles.role}>
                      {user.role === 'ADMIN' ? 'Administrator' : 'User'}
                    </span>
                  </td>
                  <td>
                    <div className={styles.rowActions}>
                      {user.id === currentUser.id ? (
                        <Link className={styles.action} to="/profile">
                          Edit profile
                        </Link>
                      ) : user.role === 'ADMIN' ? null : (
                        <>
                          <button
                            className={styles.action}
                            type="button"
                            aria-label={`Edit ${user.name}`}
                            disabled={refreshing}
                            onClick={() => openDialog({ type: 'edit', user })}
                          >
                            Edit
                          </button>
                          <button
                            className={`${styles.action} ${styles.deleteAction}`}
                            type="button"
                            aria-label={`Delete ${user.name}`}
                            disabled={refreshing}
                            onClick={() => openDialog({ type: 'delete', user })}
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {action && (
        <UserDialog action={action} onCancel={() => setAction(null)} onComplete={completeAction} />
      )}
    </section>
  );
}
