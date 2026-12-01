import {ResponsiveContainer,BarChart,Bar,XAxis,YAxis,Tooltip} from 'recharts';
import { useTranslation } from 'react-i18next';
import { useUiTranslation } from "../../../i18n/useUiTranslation.jsx";
import DashboardActivityChart from './components/DashboardActivityChart';
import DashboardMetricCard from './components/DashboardMetricCard';
import DashboardPeriodFilter from './components/DashboardPeriodFilter';
import useAdminDashboard from './hooks/useAdminDashboard';
import { formatGeneratedAt } from './utils/dashboardFormatters';
import styles from './AdminDashboardPage.module.css';
import useUrlQueryState, { queryParam } from '../../../hooks/useUrlQueryState';

const DASHBOARD_QUERY_SCHEMA = {
  period: queryParam.enum(['this-year', '12-months', '6-months', '30-days', 'week', '24-hours'], '12-months'),
  testSkill: { ...queryParam.enum(['ALL', 'READING', 'LISTENING', 'WRITING', 'GRAMMAR_VOCAB', 'SPEAKING','FULL_TEST'], 'ALL'), param: 'testsSkill' },
  activitySkill: { ...queryParam.enum(['ALL', 'READING', 'LISTENING', 'WRITING', 'GRAMMAR_VOCAB', 'SPEAKING','FULL_TEST'], 'ALL'), param: 'activitySkill' },
};

function DashboardSkeleton() {
  const ui = useUiTranslation();
  return (
    <div className={styles.skeletonGrid} aria-label={ui("Loading dashboard")} role="status">
      <div className={styles.skeletonCard} />
      <div className={styles.skeletonCard} />
      <div className={styles.skeletonChart} />
      <div className={styles.skeletonChart} />
    </div>
  );
}

export default function AdminDashboardPage() {
  const { t, i18n } = useTranslation();
  const periodDate = timestamp => new Date(timestamp).toLocaleDateString(i18n.language, { timeZone: 'Asia/Ho_Chi_Minh' });
  const ui = useUiTranslation();
  const [urlState, setUrlState] = useUrlQueryState(DASHBOARD_QUERY_SCHEMA);
  const { period, testSkill, activitySkill } = urlState;
  const setPeriod = value => setUrlState({ period: value });
  const setTestSkill = value => setUrlState({ testSkill: value });
  const setActivitySkill = value => setUrlState({ activitySkill: value });
  const { data, loading, error, retry } = useAdminDashboard(period);

  return (
    <div className={styles.page} aria-busy={loading}>
      <div className={styles.toolbar}>
        <DashboardPeriodFilter value={period} onChange={setPeriod} />
        {data && <span className={styles.updatedAt}>{ ui("Updated") + ' ' }{formatGeneratedAt(data.generatedAt)} (UTC+7)</span>}
      </div>

      {loading && !data ? <DashboardSkeleton /> : null}
      {error && !data ? (
        <section className={styles.errorState} role="alert">
          <strong>{ui("Dashboard data could not be loaded.")}</strong>
          <span>{ui.error(error)}</span>
          <button type="button" onClick={retry}>{ui("Try again")}</button>
        </section>
      ) : null}

      {data ? (
        <>
          {error && <div className={styles.refreshError} role="status">{ ui("The latest refresh failed. Showing the previous data.") + ' ' }<button type="button" onClick={retry}>{ui("Try again")}</button></div>}
          <section className={styles.metricGrid}>
            <DashboardMetricCard id="learners" title={ui("Active Learners")} metric={data.metrics.activeLearners} />
            <DashboardMetricCard id="users" title={ui("New Users")} metric={data.metrics.newUsers} />
          </section>
          {data.fullTests && <article className={styles.chartPanel}><h2>{t('nav.fullTest')}</h2><p>{periodDate(data.period.start)} → {periodDate(Date.parse(data.period.end) - 1)} · {t('fullTest.EXAM')}</p>
              <div className={styles.metricGrid}>{[
                ['published',data.fullTests.published],['started',data.fullTests.started],['SUBMITTED',data.fullTests.completed,(data.fullTests.started?Math.round(100*data.fullTests.completed/data.fullTests.started):0)+'%'],
                ['ABANDONED',data.fullTests.abandoned,t('fullHistory.WAITING_AI')+' · '+data.fullTests.waiting]
              ].map(([key,value,changeLabel])=><DashboardMetricCard key={key} title={t('fullHistory.'+key)} metric={{value,changeLabel}}/>)}</div>
              <h3>{t('fullHistory.distribution')}</h3><div style={{height:160}}><ResponsiveContainer width="100%" height="100%"><BarChart data={['A1','A2','B1','B2','C'].map(band=>({band,count:data.fullTests.distribution?.[band]??0}))}><XAxis dataKey="band"/><YAxis allowDecimals={false}/><Tooltip/><Bar name={t('fullHistory.SUBMITTED')} dataKey="count" fill="var(--brand)"/></BarChart></ResponsiveContainer></div></article>}
          {data.scaleReviews?.length > 0 && <details className={styles.chartPanel}>
            <summary>{t('writingAi.scaleReviews')}</summary>
            <ul>{data.scaleReviews.map(row => <li key={row.id}>
              {t('writingAi.scaleReviewItem', { skill: row.component, id: row.id, estimate: row.estimate, opinion: row.opinion })}
            </li>)}</ul>
          </details>}
          <DashboardActivityChart includeSets title={ui("Tests Created")} data={data.series.testsCreated} skill={testSkill} onSkillChange={setTestSkill} />
          <DashboardActivityChart title={ui("Test Activity")} data={data.series.testActivity} skill={activitySkill} onSkillChange={setActivitySkill} />
        </>
      ) : null}
    </div>
  );
}
