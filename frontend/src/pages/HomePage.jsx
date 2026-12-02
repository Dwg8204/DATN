import HeroBanner from '../components/shared/HeroBanner/HeroBanner';
import SkillCard from '../components/shared/SkillCard/SkillCard';
import FeatureShowcase from '../components/shared/FeatureShowcase/FeatureShowcase';
import styles from './HomePage.module.css';
import { useTranslation } from 'react-i18next';

const skillCards = [
  {
    image: 'https://res.cloudinary.com/dkrisyrlh/image/upload/f_auto,q_auto/v1791201131/aptimate/home/skills/listening-aa32623e9ab4.png',
    alt: 'Listening',
    path: '/listening/overview',
  },
  {
    image: 'https://res.cloudinary.com/dkrisyrlh/image/upload/f_auto,q_auto/v1791201132/aptimate/home/skills/reading-2c935bd93738.png',
    alt: 'Reading',
    path: '/reading',
  },
  {
    image: 'https://res.cloudinary.com/dkrisyrlh/image/upload/f_auto,q_auto/v1791201133/aptimate/home/skills/writing-64b5af9d7cb7.png',
    alt: 'Writing',
    path: '/writing/overview',
  },
  {
    image: 'https://res.cloudinary.com/dkrisyrlh/image/upload/c_crop,g_north_west,h_512,w_512,x_160,y_0/f_auto,q_auto/v1791201134/aptimate/home/skills/speaking-277b42fafbd0.png',
    alt: 'Speaking',
    path: '/speaking/overview',
  },
  {
    image: 'https://res.cloudinary.com/dkrisyrlh/image/upload/c_limit,h_512,w_512/f_auto,q_auto/v1791201716/aptimate/home/skills/grammar-vocab-f4ad6ae5fcf6.png',
    alt: 'Grammar & Vocab',
    path: '/grammar-vocab/overview',
  },
  {
    image: 'https://res.cloudinary.com/dkrisyrlh/image/upload/c_crop,g_north_west,h_512,w_512,x_100,y_0/f_auto,q_auto/v1791201135/aptimate/home/skills/dictation-67d2cc5f3d5c.png',
    alt: 'Dictation',
    path: '/dictation',
  },
];

export default function HomePage() {
  const { t } = useTranslation();
  return (
    <div className={styles.page}>
      <HeroBanner />
      <div className={styles.skillsSection}>
        <span className={styles.skillsTitle}>{t('home.chooseSkill')}</span>
        <div className={styles.skillsGrid}>
          {skillCards.map(card => <SkillCard key={card.alt} image={card.image} alt={card.alt} to={card.path} />)}
        </div>
      </div>
      <FeatureShowcase />
    </div>
  );
}

