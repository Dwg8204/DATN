import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import api from '../../../services/api';
import AuthFlow from '../components/AuthFlow';
import styles from '../components/AuthFlow.module.css';

const privacySections = [['providers', 'providerText'], ['sessions', 'sessionText'], ['learning', 'learningText']];
const deletionSections = [['unlink', 'unlinkText'], ['erase', 'eraseText'], ['check', 'checkText']];

export default function AuthPrivacyPage({ deletion = false }) {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    api.get('/auth/providers', { notifyOnError: false, skipAuthRefresh: true })
      .then(({ data }) => {
        if (active) { setEmail(data.supportEmail || ''); setStatus('ready'); }
      }).catch(() => { if (active) setStatus('error'); });
    return () => { active = false; };
  }, [attempt]);

  const sections = deletion ? deletionSections : privacySections;
  return <AuthFlow title={t(deletion ? 'auth.dataPrivacy.delete' : 'auth.dataPrivacy.privacy')}
    description={t(deletion ? 'auth.dataPrivacy.scope' : 'auth.dataPrivacy.intro')}>
    <div className={styles.form}>
      {sections.map(([heading, copy]) => <section className={styles.policySection} key={heading}>
        <h2>{t('auth.dataPrivacy.' + heading)}</h2><p>{t('auth.dataPrivacy.' + copy)}</p>
      </section>)}
      {!deletion && <Link className={styles.link} to="/data-deletion">{t('auth.dataPrivacy.how')}</Link>}
      {email ? <a className={deletion ? styles.primary : styles.secondary} href={'mailto:' + email} title={email}>
        {t('auth.dataPrivacy.contact')}
      </a> : <p role="status" className={styles.status}>
        {t(status === 'error' ? 'auth.dataPrivacy.contactFailed' : status === 'loading' ? 'auth.dataPrivacy.loading' : 'auth.dataPrivacy.noContact')}
      </p>}
      {status === 'error' && <button className={styles.secondary} onClick={() => { setStatus('loading'); setAttempt(value => value + 1); }}>
        {t('auth.dataPrivacy.retry')}
      </button>}
      {deletion && <Link className={styles.link} to="/account/connections">{t('auth.dataPrivacy.connections')}</Link>}
    </div>
  </AuthFlow>;
}
