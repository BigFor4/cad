import { useId, useState } from 'react';
import { useTranslation } from '../i18n';
import { Icon } from './Icon';

export function PasswordField({
  label,
  name,
  autoComplete,
  minLength,
}: {
  label: string;
  name: string;
  autoComplete: 'current-password' | 'new-password';
  minLength?: number;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [visible, setVisible] = useState(false);
  const action = t(visible ? 'account.hidePassword' : 'account.showPassword');
  return (
    <div className="password-field">
      <label htmlFor={id}>{label}</label>
      <div className="password-input">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          name={name}
          autoComplete={autoComplete}
          minLength={minLength}
          maxLength={256}
          required
        />
        <button
          type="button"
          className="password-toggle"
          aria-label={action}
          title={action}
          aria-controls={id}
          aria-pressed={visible}
          onClick={() => setVisible((value) => !value)}
        >
          <Icon name={visible ? 'eyeOff' : 'eye'} size={19} />
        </button>
      </div>
    </div>
  );
}
