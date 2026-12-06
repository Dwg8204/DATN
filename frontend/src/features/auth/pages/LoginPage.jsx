import { CircleCheck } from 'lucide-react';
import SocialButtons from '../components/SocialButtons';
import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import PasswordInput from '../components/PasswordInput';
import AuthFlow from '../components/AuthFlow';
import styles from '../components/AuthFlow.module.css';
import { useAuth } from '../../../context/AuthContext';
import { authApi } from '../services/authApi';
import { useToast } from '../../../context/ToastContext';
import { validateEmail } from '../utils/emailValidation';
import { safeReturnPath } from '../utils/authorization';
import { useTranslation } from 'react-i18next';
import { normalizeApiError } from '../../../services/apiError';

export default function LoginPage() {
  const { t } = useTranslation();
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { showError, dismissToast } = useToast();
  
  const [email, setEmail] = useState(location.state?.email || '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    if (busy) return;
    dismissToast();

    const validationError = validateEmail(email, t) || (!password && t('auth.passwordRequired'));
    if (validationError) {
      showError(validationError);
      return;
    }

    setBusy(true);
    try {
      const result = await authApi.login({ email: email.trim(), password });
      login(result);
      navigate(safeReturnPath(location.state?.from, result.profile?.role), { replace: true });
    } catch (requestError) {
      const error = normalizeApiError(requestError, t('auth.loginFailed'));
      showError(t(`auth.errors.${error.code}`, { defaultValue: error.message || t('auth.loginFailed') }));
    }
    finally { setBusy(false); }
  };
  return (
    <AuthFlow title={t('auth.flow.signIn')} description={t('auth.flow.loginDescription')}>
      {location.state?.passwordUpdated && <p className={styles.successNotice} role="status">
        <CircleCheck size={18} aria-hidden="true" />{t('auth.recovery.success')}
      </p>}
      <SocialButtons expanded />
      <form className={styles.form} onSubmit={handleLogin} noValidate>
        <label className={styles.field}>
          {t('auth.email')}
          <input type="email" name="email" autoComplete="username" required value={email}
            onChange={event => setEmail(event.target.value)} />
        </label>
        <div className={styles.field}>
          <label htmlFor="login-password">{t('auth.password')}</label>
          <PasswordInput id="login-password" name="password" wrapperClassName={styles.inputWrap}
            autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} />
        </div>
        <Link className={styles.link} to="/forgot-password">{t('auth.forgotPassword')}</Link>
        <button type="submit" className={styles.primary} disabled={busy}>
          {busy ? t('auth.loggingIn') : t('auth.flow.signIn')}
        </button>
        <Link className={styles.link} to="/signup">{t('auth.flow.signupLink')}</Link>
      </form>
      <p className={styles.legal}>
        <Link to="/privacy">{t('auth.flow.privacy')}</Link> · <Link to="/data-deletion">{t('auth.flow.deletion')}</Link>
      </p>
    </AuthFlow>
  );
}
