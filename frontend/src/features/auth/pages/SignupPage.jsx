import { LockKeyhole, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { useToast } from '../../../context/ToastContext';
import { useUiTranslation } from '../../../i18n/useUiTranslation';
import AuthFlow from '../components/AuthFlow';
import styles from '../components/AuthFlow.module.css';
import PasswordInput from '../components/PasswordInput';
import SocialButtons from '../components/SocialButtons';
import { authApi, getApiError } from '../services/authApi';
import { validateEmail } from '../utils/emailValidation';
import { validatePassword } from '../utils/passwordValidation';

export default function SignupPage() {
  const { t } = useTranslation();
  const ui = useUiTranslation();
  const navigate = useNavigate();
  const { showError, showSuccess, dismissToast } = useToast();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [emailVisited, setEmailVisited] = useState(false);
  const [passwordVisited, setPasswordVisited] = useState(false);

  const emailError = validateEmail(email, t);
  const passwordError = validatePassword(password, password);
  const mismatch = confirmPassword.length > 0 && password !== confirmPassword;
  const canSubmit = firstName.trim() && lastName.trim() && !emailError && !passwordError && password === confirmPassword;
  const showEmailError = emailVisited && Boolean(emailError);
  const showPasswordError = passwordVisited && Boolean(passwordError);

  async function handleSignup(event) {
    event.preventDefault();
    if (busy || !canSubmit) return;
    dismissToast();
    setBusy(true);
    try {
      await authApi.register({
        firstName: firstName.trim(), lastName: lastName.trim(), email: email.trim(), password, confirmPassword,
      });
      showSuccess(t('auth.flow.verificationSent'));
      navigate('/auth/verify-email');
    } catch (error) {
      showError(getApiError(error, t('auth.flow.signupFailed')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFlow title={t('auth.flow.createAccount')} description={t('auth.flow.signupDescription')}>
      <SocialButtons expanded />
      <form className={styles.form} onSubmit={handleSignup} noValidate>
        <div className={styles.names}>
          <label className={styles.field}>
            {t('auth.flow.familyName')} *
            <input id="signup-last-name" name="lastName" autoComplete="family-name" maxLength={100}
              required disabled={busy} value={lastName} title={lastName || undefined} onChange={event => setLastName(event.target.value)} />
          </label>
          <label className={styles.field}>
            {t('auth.flow.givenName')} *
            <input id="signup-first-name" name="firstName" autoComplete="given-name" maxLength={100}
              required disabled={busy} value={firstName} title={firstName || undefined} onChange={event => setFirstName(event.target.value)} />
          </label>
        </div>
        <div className={styles.field}>
          <label htmlFor="signup-email">{t('auth.email')} *</label>
          <input id="signup-email" type="email" name="email" autoComplete="email" maxLength={320}
            placeholder={t('auth.flow.emailPlaceholder')} required disabled={busy} value={email} title={email || undefined}
            aria-invalid={showEmailError || undefined} aria-describedby={showEmailError ? 'signup-email-error' : undefined}
            onBlur={() => setEmailVisited(true)} onChange={event => setEmail(event.target.value)} />
          {showEmailError && <p className={styles.error} id="signup-email-error">{emailError}</p>}
        </div>
        <div className={styles.field}>
          <label htmlFor="signup-password">{t('auth.password')} *</label>
          <PasswordInput id="signup-password" name="password" wrapperClassName={styles.inputWrap}
            autoComplete="new-password" required disabled={busy} value={password}
            aria-invalid={showPasswordError || undefined}
            aria-describedby={showPasswordError ? 'signup-password-hint signup-password-error' : 'signup-password-hint'}
            onBlur={() => setPasswordVisited(true)} onChange={event => setPassword(event.target.value)} />
        </div>
        <p id="signup-password-hint" className={styles.hint}>
          <LockKeyhole size={16} aria-hidden="true" />{t('auth.flow.passwordHint')}
        </p>
        {showPasswordError && <p className={styles.error} id="signup-password-error">{ui(passwordError)}</p>}
        <div className={styles.field}>
          <label htmlFor="signup-confirm">{t('auth.flow.confirmPassword')} *</label>
          <PasswordInput id="signup-confirm" name="confirmPassword" wrapperClassName={styles.inputWrap}
            autoComplete="new-password" required disabled={busy} value={confirmPassword}
            aria-invalid={mismatch || undefined} aria-describedby={mismatch ? 'signup-confirm-error' : undefined}
            onChange={event => setConfirmPassword(event.target.value)} />
        </div>
        {mismatch && <p className={styles.inlineError} id="signup-confirm-error" role="status">
          <TriangleAlert size={16} aria-hidden="true" />{t('auth.flow.passwordMismatch')}
        </p>}
        <button type="submit" className={styles.primary} disabled={busy || !canSubmit} aria-busy={busy}>
          {t(busy ? 'auth.flow.creatingAccount' : 'auth.flow.signupAction')}
        </button>
        <Link className={styles.link} to="/login">{t('auth.flow.loginLink')}</Link>
      </form>
      <p className={styles.legal}>
        <Link to="/privacy">{t('auth.flow.privacy')}</Link> · <Link to="/data-deletion">{t('auth.flow.deletion')}</Link>
      </p>
    </AuthFlow>
  );
}
