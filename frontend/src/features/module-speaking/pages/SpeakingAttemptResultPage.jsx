import { sessionBackPath } from '../../full-test/attempt/sessionBackPath.js';
import { useTranslation } from 'react-i18next';
import { useUiTranslation } from "../../../i18n/useUiTranslation.jsx";
import ResultBackButton from '../../../components/common/ResultBackButton.jsx';
import AssessmentProgress from '../../test-attempts/components/AssessmentProgress.jsx';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AttemptPageState } from '../../test-attempts/components/AttemptPageState.jsx';
import { useAttemptResult } from '../../test-attempts/hooks/useAttemptResult.js';
import SpeakingAiConsentGate from '../components/SpeakingAiConsentGate.jsx';
import styles from './SpeakingResultPage.module.css';
import extra from './SpeakingAttemptResultPage.module.css';

import { speakingOverallReport } from '../utils/speakingFeedback.js';

export default function SpeakingAttemptResultPage() {
  const ui = useUiTranslation();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const attemptId = params.get('attemptId');
  const isPractice = params.get('practice') === 'true';
  const { data, loading, error, paused, refresh } = useAttemptResult(attemptId, 'SPEAKING');
  if (loading || (error && !data)) return <AttemptPageState loading={loading} error={error}
    backHref={isPractice ? '/speaking/practice' : '/speaking/tests'} />;
  if (!data?.result) return <AttemptPageState error={ui("This Speaking result is not available.")}  backHref={isPractice ? '/speaking/practice' : '/speaking/tests'} />;

  const assessment = data.result.speaking;
  const isFullSkill = data.scope === 'FULL_SKILL';
  const report = speakingOverallReport(assessment, t);
  const findings = report?.findings || [];
  const overview = findings.filter(row => ['writingAi.strengths', 'writingAi.weaknesses'].includes(row.title));
  const followUp = findings.filter(row => !overview.includes(row));
  const scoreReason = followUp.find(row => row.title === 'speakingDetailedFeedback.scoreReason');
  if (report?.reason) {
    if (scoreReason) {
      followUp[followUp.indexOf(scoreReason)] = { ...scoreReason, text: [report.reason, scoreReason.text].join(' ') };
    } else followUp.unshift({title: 'speakingDetailedFeedback.scoreReason', text: report.reason});
  }
  if (report?.practice) followUp.push({title: 'writingAi.priorities', text: report.practice});
  const rating = !isFullSkill && assessment?.taskRatings?.[0];
  const scoreLabel = assessment?.taskRatings
    ? t('writingAi.estimatedScoreValue', { score: data.score, max: data.maxScore ?? data.result.maxScore })
    : ui("{{value0}} / 50 · Practice score", { value0: Number(data.score).toFixed(2) });

  return <div className={styles.page}><div className={styles.contentWrap}>
    {data.result.method !== 'PENDING_AI' && <AssessmentProgress attemptId={attemptId} data={data} error={error} refresh={refresh} />}
    <div className={styles.topSection}>
      <section className={styles.cefrBox}>
        <h1 className={styles.cefrLabel}>{!isFullSkill ? t('speakingDetailedFeedback.partAssessment') : assessment?.provider === 'RANDOM' ? ui("CEFR · Simulated") : ui("CEFR · AI estimate")}</h1>
        {isFullSkill && <strong className={data.estimatedCefr ? styles.cefrValue : extra.pendingScore}>{data.estimatedCefr || ui("Not assessed")}</strong>}
        {(!isFullSkill || assessment && data.score != null) && <span className={extra.totalScore}>{assessment && data.score != null ? scoreLabel : ui("Not assessed")}{rating?.hasLanguage && ` (${rating.ratingDescriptorLevel})`}</span>}
      </section>
      <section className={styles.reportBox}>
        <h2 className={styles.reportTitle}>{ui("Report")}</h2>
        {(!isFullSkill || data.result.method !== 'PENDING_AI') && <p className={styles.reportSub}>{!isFullSkill ? t('speakingDetailedFeedback.partCefrNotice') : assessment?.provider === 'RANDOM' ? ui("Legacy simulated result; the audio has not been analyzed by AI.") : data.result.gradingNotice}</p>}
        {!isFullSkill && assessment?.provider === 'RANDOM' && <p className={styles.reportSub}>{ui("Legacy simulated result; the audio has not been analyzed by AI.")}</p>}
        {isFullSkill && !assessment?.taskRatings?.length && !assessment?.transcriptOnly && assessment?.cefrReason &&
          <p className={styles.reportSub}>{assessment.cefrReason}</p>}
        {data.result.method === 'PENDING_AI' && <SpeakingAiConsentGate requireWhenDisabled><AssessmentProgress attemptId={attemptId} data={data} error={error} paused={paused} refresh={refresh} /></SpeakingAiConsentGate>}
        {report ? <div className={extra.overallReport}>
          <p>{report.summary}</p>
          {overview.map(({title, text}) => <section key={title}><h3>{t(title)}</h3><p>{text}</p></section>)}
        </div> : assessment?.provider === 'LLM' && !assessment.cefrReason && <p className={extra.pending}>{t('speakingDetailedFeedback.noReport')}</p>}
      </section>
    </div>
    {followUp.length > 0 && <div className={styles.reportBox}>
      <div className={extra.followUp}>
        {followUp.map(({title, text}) => <section key={title}><h2 className={styles.reportTitle}>{t(title)}</h2><p>{text}</p></section>)}
      </div>
    </div>}
    <div className={styles.actionRow}>
      <ResultBackButton preferTarget={Boolean(data.fullTest)} to={sessionBackPath(data.fullTest) ?? (isPractice ? '/speaking/practice' : '/speaking/tests')} />
      <button className={styles.tryAgainBtn} onClick={() => navigate(`/speaking/detail-result?attemptId=${attemptId}${isPractice ? '&practice=true' : ''}${params.get('model')==='groq'?'&model=groq':''}`)}>{ui("View detail result")}</button>
    </div>
  </div></div>;
}
