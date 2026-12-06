import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AuthFlow from '../components/AuthFlow';
import styles from '../components/AuthFlow.module.css';
import { authApi } from '../services/authApi';
import { validateEmail } from '../utils/emailValidation';
import { resetEmailKey, resetAttemptsKey } from '../utils/passwordRecovery';

export default function ForgotPasswordEmailPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState(location.state?.email || '');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const invalid = Boolean(validateEmail(email));
  const showInvalid = touched && invalid;

  async function send(event) {
    event.preventDefault();
    setTouched(true);
    if (busy || invalid) return;
    setBusy(true);
    try {
      const address = email.trim().toLowerCase();
      const result = await authApi.requestPasswordOtp(address, i18n.resolvedLanguage === 'vi' ? 'vi' : 'en');
      sessionStorage.setItem(resetEmailKey, address);
      sessionStorage.setItem(resetAttemptsKey, String(result.maxAttempts ?? 5));
      navigate('/forgot-password/verify-otp');
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return <AuthFlow title={t('auth.recovery.requestTitle')} description={t(failed ? 'auth.recovery.retryDescription' : 'auth.recovery.requestDescription')}>
    <form className={styles.form} onSubmit={send} noValidate>
      <label className={styles.field}>{t('auth.recovery.email')}
        <input type="email" autoComplete="email" required maxLength={320} placeholder={t('auth.flow.emailPlaceholder')}
          value={email} onChange={event => { setEmail(event.target.value); setFailed(false); }}
          onBlur={() => setTouched(true)} disabled={busy} aria-invalid={showInvalid || undefined}
          aria-describedby={showInvalid ? 'email-error' : undefined} />
      </label>
      {showInvalid && <p id="email-error" className={styles.error} role="alert">{t('auth.recovery.emailInvalid')}</p>}
      {failed && <p className={styles.error} role="alert">{t('auth.recovery.sendFailed')}</p>}
      <button className={styles.primary} disabled={busy || invalid} aria-busy={busy}>
        {t(busy ? 'auth.flow.sending' : failed ? 'auth.recovery.retrySend' : 'auth.recovery.send')}
      </button>
      <Link className={styles.link} to="/login">{t('auth.recovery.back')}</Link>
    </form>
  </AuthFlow>;
}
