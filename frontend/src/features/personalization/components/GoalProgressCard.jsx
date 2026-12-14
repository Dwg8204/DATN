import SkillIcon from '../../../components/common/SkillIcon';
import controls from '../../../components/common/LearningControls.module.css';
import PageLoader from '../../../components/common/PageLoader.jsx';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import styles from './Personalization.module.css';
import ui from './LearningSurfaces.module.css';

export default function GoalProgressCard({ data, error = false }) {
  const { t } = useTranslation();
  const progress = data?.snapshot?.goal;
  return <section className={`${styles.card} ${ui.goalProgress}`}>
    <h2>{t('personalization.progressTitle')}</h2>
    {error ? <p role="alert" className={styles.error}>{t('personalization.loadFailed')}</p> : !data ? <PageLoader compact /> : !progress ? <p>{t('personalization.noGoal')}</p> : <>
      <div className={ui.goalReadout}><strong>{progress.completed}<small> / {progress.targetTests}</small></strong><p>{t('personalization.goalSummary', data.goal)}</p></div>
      <progress className={controls.meter} aria-label={t(data.cycle ? 'personalizationCycle.pace' : 'personalization.progressTitle')} value={Math.min(progress.completed, progress.targetTests)} max={progress.targetTests} />
      <p><strong>{t(`personalization.pace.${progress.status}`)}</strong> · {t('personalization.expected', { expected: progress.expected, pace: progress.requiredPace, days: progress.remainingDays })}</p>
      {progress.targetReached && !data.cycle && <p>{t('personalization.reached')}</p>}
      {data.cycle
        ? <p><strong>{t(`personalizationCycle.${data.cycle.status}`)}</strong></p>
        : <p>CEFR · <strong>{data.snapshot.band?.overallEstimate ?? 'N/A'}</strong></p>}
      <dl className={ui.goalSkills}>
        {['SPEAKING', 'LISTENING', 'GRAMMAR_VOCAB', 'READING', 'WRITING'].map(skill => (
          <div key={skill}>
            <dt><SkillIcon component={skill} />{t('personalization.ability.skills.' + skill)}</dt>
            <dd>{data.cycle
              ? skill === 'GRAMMAR_VOCAB' ? t('personalizationCycle.notApplicable') : data.cycle.measurement?.skills?.find(row => row.component === skill && row.status === 'FULL')?.cefr ?? 'N/A'
              : data.snapshot.band?.bySkill?.find(row => row.skill === skill)?.band ?? 'N/A'}</dd>
          </div>
        ))}
      </dl>
      <p className={styles.muted}>{t('personalization.habit', data.snapshot.habit)} · {data.goal.timezone}</p>
    </>}
    <Link to="/profile">{t('personalization.title')}</Link>
  </section>;
}
