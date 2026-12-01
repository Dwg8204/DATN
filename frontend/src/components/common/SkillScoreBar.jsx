import styles from './SkillScoreBar.module.css';

export default function SkillScoreBar({score}) {
  return <span className={styles.track} aria-hidden="true">
    <i style={{width: Math.min(100, Math.max(0, (score ?? 0) * 2)) + '%'}} />
  </span>;
}
