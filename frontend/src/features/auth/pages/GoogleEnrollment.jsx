import { Clock, ExternalLink, LockKeyhole, Mail, RotateCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import api from '../../../services/api';
import AuthFlow from '../components/AuthFlow';
import styles from '../components/AuthFlow.module.css';
import PasswordInput from '../components/PasswordInput';
import { validatePassword } from '../utils/passwordValidation';

export default function GoogleEnrollment({ registration, errorMessage }) {
  const { t } = useTranslation();
  const [firstName, setFirstName] = useState(registration.firstName);
  const [lastName, setLastName] = useState(registration.lastName);
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState(registration.codeSent);
  const [cooldown, setCooldown] = useState(registration.resendAfterSeconds || 0);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [resent, setResent] = useState(false);
  const email = registration.email;

  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown(seconds => Math.max(0, seconds - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function send(event) {
    event.preventDefault();
    if (busy || cooldown) return;
    setBusy(true);
    setFailure('');
    setResent(false);
    try {
      await api.post('/auth/registration/send-code', {
        email, firstName: firstName.trim(), lastName: lastName.trim(), ...(sent ? {} : { password }),
      }, { notifyOnError: false, skipAuthRefresh: true });
      setPassword('');
      setResent(sent);
      setSent(true);
      setCooldown(60);
    } catch (error) {
      setFailure(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return <AuthFlow
    title={t(sent ? 'auth.flow.inbox' : 'auth.flow.profile')}
    description={t(sent ? 'auth.flow.inboxDescription' : 'auth.flow.profileDescription')}>
    <form className={styles.form} onSubmit={send}>
      {sent ? <>
        <div className={styles.receiver}>
          <Mail size={23} aria-hidden="true" />
          <div><small>{t('auth.flow.recipient')}</small><strong>{email}</strong></div>
        </div>
        <p className={styles.hint}><Clock size={16} aria-hidden="true" />{t('auth.flow.expires')}</p>
        <p className={styles.hint}><Mail size={16} aria-hidden="true" />{t('auth.flow.spam')}</p>
        {/@(gmail|googlemail)\.com$/i.test(email) && <a className={styles.primary} href="https://mail.google.com/" target="_blank" rel="noopener noreferrer">
          <ExternalLink size={18} aria-hidden="true" />{t('auth.flow.openGmail')}
        </a>}
      </> : <>
        <div className={styles.names}>
          <label className={styles.field}>{t('auth.flow.familyName')} *
            <input name="lastName" autoComplete="family-name" maxLength={100} required disabled={busy}
              value={lastName} onChange={event => setLastName(event.target.value)} />
          </label>
          <label className={styles.field}>{t('auth.flow.givenName')} *
            <input name="firstName" autoComplete="given-name" maxLength={100} required disabled={busy}
              value={firstName} onChange={event => setFirstName(event.target.value)} />
          </label>
        </div>
        <label className={styles.field}>{t('auth.flow.googleEmail')}
          <span className={styles.inputWrap}><input type="email" value={email} readOnly /><LockKeyhole size={17} aria-hidden="true" /></span>
        </label>
        <div className={styles.field}>
          <label htmlFor="google-password">{t('auth.flow.newPassword')} *</label>
          <PasswordInput id="google-password" name="password" value={password} wrapperClassName={styles.inputWrap}
            onChange={event => setPassword(event.target.value)} aria-describedby="google-password-hint"
            required maxLength={128} autoComplete="new-password" disabled={busy} />
        </div>
        <p id="google-password-hint" className={styles.hint}><LockKeyhole size={16} aria-hidden="true" />{t('auth.flow.passwordHint')}</p>
      </>}
      {failure && <p role="alert" className={styles.error}>{failure}</p>}
      {resent && <p role="status" className={styles.status}>{t('auth.flow.resent')}</p>}
      <button type="submit" className={sent ? styles.secondary : styles.primary}
        disabled={busy || cooldown > 0 || (!sent && (!email || !firstName.trim() || !lastName.trim() || Boolean(validatePassword(password, password))))}>
        {sent && <RotateCw size={17} aria-hidden="true" />}
        {busy ? t('auth.flow.sending') : cooldown ? t('auth.flow.cooldown', { seconds: cooldown }) : t(sent ? 'auth.flow.resend' : 'auth.flow.send')}
      </button>
      <Link className={styles.link} to={sent ? '/signup' : '/login'}>{t(sent ? 'auth.flow.restart' : 'auth.flow.loginLink')}</Link>
    </form>
  </AuthFlow>;
}
