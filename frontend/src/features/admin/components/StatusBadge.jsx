import styles from './StatusBadge.module.css';
export default function StatusBadge({ status }) { const display = ({ PUBLISHED: 'Published', DRAFT: 'Draft', ARCHIVED: 'Archived' })[status] ?? status; const key = display === 'Done' || display === 'Published' ? 'success' : display === 'Draft' ? 'draft' : 'muted'; return <span className={`${styles.badge} ${styles[key]}`}>{display}</span>; }
