import { useState } from 'react';
import { Mail } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import AuthFlow from '../components/AuthFlow';
import styles from '../components/AuthFlow.module.css';
import { authApi } from '../services/authApi';
import { normalizeApiError } from '../../../services/apiError';
import { resetEmailKey, resetAttemptsKey } from '../utils/passwordRecovery';

export default function ForgotPasswordOTPPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const email = sessionStorage.getItem(resetEmailKey);
  const [remaining, setRemaining] = useState(() => Number(sessionStorage.getItem(resetAttemptsKey) ?? 5));
  const [otp, setOtp] = useState('');
  const [activeDigit, setActiveDigit] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const locked = remaining <= 0;

  async function verify(event) {
    event.preventDefault();
    if (busy || locked || otp.length !== 6) return;
    setBusy(true);
    setError('');
    try {
      await authApi.verifyPasswordOtp(email, otp);
      navigate('/forgot-password/reset', { replace: true });
    } catch (requestError) {
      const failure = normalizeApiError(requestError);
      if (failure.code === 'OTP_INVALID_OR_EXPIRED' || failure.code === 'OTP_ATTEMPTS_EXCEEDED') {
        const left = failure.code === 'OTP_ATTEMPTS_EXCEEDED' ? 0 : Math.max(0, remaining - 1);
        sessionStorage.setItem(resetAttemptsKey, String(left));
        setRemaining(left);
        setError(t('auth.recovery.invalid'));
      } else {
        setError(failure.message);
      }
    } finally {
      setBusy(false);
    }
  }

  if (!email) return <Navigate to="/forgot-password" replace />;
  return <AuthFlow title={t(locked ? 'auth.recovery.requestNew' : 'auth.recovery.verifyTitle')}
    description={t(locked ? 'auth.recovery.locked' : 'auth.recovery.verifyDescription')}>
    <form className={styles.form} onSubmit={verify}>
      <div className={styles.receiver}><Mail size={23} aria-hidden="true" />
        <div><small>{t('auth.flow.recipient')}</small><strong>{email}</strong></div>
      </div>
      {!locked && <>
        <div className={styles.field}>
          <label htmlFor="recovery-code">{t('auth.recovery.code')}</label>
          <div className={styles.codeGroup}>
            <input id="recovery-code" className={styles.codeInput} type="text" inputMode="numeric" autoComplete="one-time-code"
              value={otp} onChange={event => { setOtp(event.target.value.replace(/\D/g, '').slice(0, 6)); setError(''); }}
              onSelect={event => setActiveDigit(Math.min(event.target.selectionStart ?? 0, 5))}
              required disabled={busy} aria-invalid={Boolean(error) || undefined} aria-describedby="code-hint" />
            <div className={styles.digits} aria-hidden="true">{Array.from({ length: 6 }, (_, i) =>
              <span key={i} data-active={i === activeDigit}>{otp[i]}</span>)}</div>
          </div>
        </div>
        <p id="code-hint" role={error ? 'alert' : undefined} className={error ? styles.error : styles.hint}>
          {!error && <Mail size={16} aria-hidden="true" />}{error || t('auth.recovery.hint')}
        </p>
        <button className={styles.primary} disabled={busy || otp.length !== 6} aria-busy={busy}>
          {t(busy ? 'auth.recovery.verifying' : 'auth.recovery.verify')}
        </button>
      </>}
      <Link to="/forgot-password" state={{ email }} className={locked ? styles.primary : styles.link}>{t('auth.recovery.requestNew')}</Link>
      {locked && <Link to="/login" className={styles.link}>{t('auth.recovery.back')}</Link>}
    </form>
  </AuthFlow>;
}
