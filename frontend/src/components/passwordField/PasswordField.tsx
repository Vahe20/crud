import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import styles from './passwordField.module.scss';

type PasswordFieldProps = Omit<ComponentProps<'input'>, 'children' | 'id' | 'type'> & {
  label: string;
  children?: ReactNode;
};

export function PasswordField({ label, children, ...inputProps }: PasswordFieldProps) {
  const id = useId();
  const field = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const form = field.current?.closest('form');
    if (!form) return;

    const hide = () => setVisible(false);
    form.addEventListener('reset', hide);
    return () => form.removeEventListener('reset', hide);
  }, []);

  return (
    <div ref={field} className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <div className={styles.control}>
        <input {...inputProps} id={id} type={visible ? 'text' : 'password'} />
        <button
          type="button"
          className={styles.visibilityToggle}
          aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
          aria-controls={id}
          disabled={inputProps.disabled}
          onClick={() => setVisible((current) => !current)}
        >
          <span className={styles.eyeIcon} aria-hidden="true" data-visible={visible} />
        </button>
      </div>
      {children}
    </div>
  );
}
