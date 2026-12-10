import { useTranslation } from 'react-i18next';
import styles from './HeroBanner.module.css';

export default function HeroBanner() {
  const { t } = useTranslation();
  return (
    <section className={styles.heroBanner} aria-labelledby="home-banner-title">
      <h1 id="home-banner-title">
        {t('home.bannerTitleFirst')}<br />{t('home.bannerTitleSecond')}
      </h1>
      <p>{t('home.bannerIntro')} <span>{t('home.bannerNext')}</span></p>
    </section>
  );
}
