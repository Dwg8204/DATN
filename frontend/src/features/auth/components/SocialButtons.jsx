import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import api from '../../../services/api';
import styles from '../pages/Identity.module.css';

const providerLogos = {
  google: 'https://res.cloudinary.com/dkrisyrlh/image/upload/c_fit,w_80,h_80/v1796287193/aptimate/auth/google-gg2.webp',
  facebook: 'https://res.cloudinary.com/dkrisyrlh/image/upload/c_fit,w_80,h_80/v1796286777/aptimate/auth/facebook.webp',
};

export function authUrl(path) {
  return `${String(api.defaults.baseURL).replace(/\/$/, '')}/auth/${path}`;
}
export default function SocialButtons() {
  const [providers, setProviders] = useState({});
  const [busy, setBusy] = useState(false);
  const { i18n } = useTranslation();
  const location = useLocation();
  const vi = i18n.language?.startsWith('vi');
  useEffect(() => {
    let active = true;
    api.get('/auth/providers', { notifyOnError: false, skipAuthRefresh: true })
      .then(({ data }) => { if (active) setProviders(data); }).catch(() => {});
    return () => { active = false; };
  }, []);
  if (!providers.google && !providers.facebook) return null;
  return <div className={styles.social}>
    <div className={styles.socialIcons}>
      {Object.keys(providerLogos).filter(provider => providers[provider]).map(provider => {
        const name = provider === 'google' ? 'Google' : 'Facebook';
        const label = vi ? `Tiếp tục với ${name}` : `Continue with ${name}`;
        return <button type="button" key={provider} disabled={busy} aria-label={label} title={label}
          onClick={() => {
            setBusy(true);
            window.location.assign(authUrl(`${provider}/start?returnTo=${encodeURIComponent(location.state?.from || '/')}`));
          }}>
          <img width="32" height="32" src={providerLogos[provider]} alt="" />
        </button>;
      })}
    </div>
    <p><Link to="/privacy">{vi ? 'Quyền riêng tư' : 'Privacy'}</Link> · <Link to="/data-deletion">{vi ? 'Xóa dữ liệu' : 'Data deletion'}</Link></p>
  </div>;
}
