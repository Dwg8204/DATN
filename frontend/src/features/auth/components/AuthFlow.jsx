import styles from './AuthFlow.module.css';

export default function AuthFlow({ title, description, children }) {
  return <section className={styles.card} aria-labelledby="auth-flow-title">
    <div className={styles.content}>
      <h1 id="auth-flow-title">{title}</h1>
      <p className={styles.description}>{description}</p>
      {children}
    </div>
  </section>;
}
