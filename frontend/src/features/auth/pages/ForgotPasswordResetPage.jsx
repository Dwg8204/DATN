import { LockKeyhole, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import AuthFlow from '../components/AuthFlow';
import styles from '../components/AuthFlow.module.css';
import PasswordInput from '../components/PasswordInput';
import { normalizeApiError } from '../../../services/apiError';
import { useUiTranslation } from '../../../i18n/useUiTranslation';
import { authApi } from '../services/authApi';
import { validatePassword } from '../utils/passwordValidation';
import { resetEmailKey, resetAttemptsKey } from '../utils/passwordRecovery';

export default function ForgotPasswordResetPage() {
  const { t } = useTranslation();
  const ui = useUiTranslation();
  const navigate = useNavigate();
  const email = sessionStorage.getItem(resetEmailKey);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [visited, setVisited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState('');
  const passwordError = validatePassword(password, password);
  const mismatch = Boolean(confirm) && confirm !== password;
  const invalidPassword = visited && Boolean(passwordError);

  async function reset(event) {
    event.preventDefault();
    if (busy || passwordError || password !== confirm) return;
    setBusy(true);
    setError('');
    try {
      await authApi.resetPassword({ newPassword: password, confirmPassword: confirm });
      sessionStorage.removeItem(resetEmailKey);
      sessionStorage.removeItem(resetAttemptsKey);
      navigate('/login', { replace: true, state: { passwordUpdated: true, email } });
    } catch (requestError) {
      const failure = normalizeApiError(requestError);
      if (['RESET_TOKEN_INVALID_OR_EXPIRED', 'RESET_TOKEN_REQUIRED'].includes(failure.code)) {
        setPassword('');
        setConfirm('');
        setExpired(true);
      } else {
        setError(failure.message);
      }
    } finally {
      setBusy(false);
    }
  }

  if (expired) return <AuthFlow title={t('auth.recovery.expired')} description={t('auth.recovery.restart')}>
    <div className={styles.form}>
      <Link className={styles.primary} to="/forgot-password" state={{ email }}>{t('auth.recovery.requestNew')}</Link>
      <Link className={styles.link} to="/login">{t('auth.recovery.back')}</Link>
    </div>
  </AuthFlow>;

  return <AuthFlow title={t('auth.recovery.resetTitle')} description={t('auth.recovery.resetDescription')}>
    <form className={styles.form} onSubmit={reset}>
      <div className={styles.field}>
        <label htmlFor="reset-new">{t('auth.recovery.password')} *</label>
        <PasswordInput id="reset-new" wrapperClassName={styles.inputWrap} required disabled={busy}
          autoComplete="new-password" maxLength={128} value={password} onChange={e => setPassword(e.target.value)}
          onBlur={() => setVisited(true)} aria-invalid={invalidPassword || undefined}
          aria-describedby={invalidPassword ? 'reset-rules reset-error' : 'reset-rules'} />
      </div>
      <p id="reset-rules" className={styles.hint}><LockKeyhole size={16} aria-hidden="true" />{t('auth.flow.passwordHint')}</p>
      {invalidPassword && <p id="reset-error" className={styles.error}>{ui(passwordError)}</p>}
      <div className={styles.field}>
        <label htmlFor="reset-confirm">{t('auth.recovery.confirm')} *</label>
        <PasswordInput id="reset-confirm" wrapperClassName={styles.inputWrap} required disabled={busy}
          autoComplete="new-password" maxLength={128} value={confirm} onChange={e => setConfirm(e.target.value)}
          aria-invalid={mismatch || undefined} aria-describedby={mismatch ? 'reset-mismatch' : undefined} />
      </div>
      {mismatch && <p id="reset-mismatch" role="status" className={styles.inlineError}><TriangleAlert size={16} aria-hidden="true" />{t('auth.flow.passwordMismatch')}</p>}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <button className={styles.primary} disabled={busy || Boolean(passwordError) || password !== confirm} aria-busy={busy}>
        {t(busy ? 'auth.recovery.saving' : 'auth.recovery.save')}
      </button>
    </form>
  </AuthFlow>;
}
