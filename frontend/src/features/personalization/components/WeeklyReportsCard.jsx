import { ChevronRight, FileText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import styles from './Personalization.module.css';
import ui from './LearningSurfaces.module.css';

export default function WeeklyReportsCard({reports = []}) {
  const { t } = useTranslation();
  if (!reports.length) return null;
  return <section className={`${styles.card} ${ui.dashboardCard}`}>
    <h2>{t('personalization.recentReports')}</h2>
    <ul className={ui.reportList}>{reports.map(report => <li key={report.id}>
      <Link className={ui.reportTile} to={`/profile/reports/${report.id}`}>
        <span className={ui.reportIcon}><FileText size={22} aria-hidden="true" /></span>
        <span><strong>{t(report.kind === 'FINAL' ? 'personalization.finalReport' : report.kind === 'MIDTERM' ? 'personalization.midtermReport' : 'personalization.weeklyReport', { week: report.weekIndex })}</strong>
      <small>{report.coversFrom} – {report.coversTo}</small></span>
        <b className={ui.openReport}>{t('personalization.openReport')} <ChevronRight size={16} aria-hidden="true" /></b>
      </Link>
    </li>)}</ul>
    <Link to="/profile/reports">{t('personalization.allReports')}</Link>
  </section>;
}
