import styles from '../../module-reading/pages/ReadingAttemptResultPage.module.css';
export default function SkillResultLayout({ label, title, children }) {
  return (
    <div className={styles.page}>
      <main className={styles.contentWrap}>
        <header className={styles.pageHeading}>
          <span>{label}</span>
          <h1>{title}</h1>
        </header>
        {children}
      </main>
    </div>
  );
}
