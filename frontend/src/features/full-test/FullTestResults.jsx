import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { normalizeApiError } from '../../services/apiError';
import api from '../../services/api';
import ResultBackButton from '../../components/common/ResultBackButton';
import SkillResultLayout from '../test-attempts/components/SkillResultLayout';
import { AttemptPageState } from '../test-attempts/components/AttemptPageState';
import { useAssessmentPolling } from '../test-attempts/hooks/useAssessmentPolling';
import { formatDuration } from '../test-attempts/utils/attemptTime';
import styles from '../module-reading/pages/ReadingAttemptResultPage.module.css';
import layout from './FullTestResults.module.css';
import Confirmation from './Confirmation';
import { listUrl, sections, useLabels } from './model';

const resultApi = {
  result: async (id, signal) => (await api.get('/full-tests/sessions/' + id + '/result', { signal })).data,
};
export default function FullTestResults() {
  const { id } = useParams(),
    { t, i18n } = useTranslation(),
    { skill, label } = useLabels();
  const tr = (key) => t('fullTestResult.' + key);
  const { data, error, loading, paused, refresh } = useAssessmentPolling(id, resultApi, 'FULL_TEST');
  const [retake, setRetake] = useState(false);
  const [retrying, setRetrying] = useState(null),
    [retryError, setRetryError] = useState('');
  async function retry(row) {
    setRetrying(row.attemptId);
    setRetryError('');
    try {
      const path =
        row.component === 'SPEAKING'
          ? '/speaking-grading/' + row.attemptId + '/full-test-retry'
          : '/' +
            (data.purpose === 'PRACTICE' ? 'practice-attempts' : 'test-attempts') +
            '/' +
            row.attemptId +
            '/assessment/retry';
      await api.post(path, {});
      refresh();
    } catch (e) {
      setRetryError(normalizeApiError(e).message);
    } finally {
      setRetrying(null);
    }
  }
  if (!data) return <AttemptPageState loading={loading} error={error} backHref="/full-test/overview" />;
  const { result, progress, purpose } = data;
  const format = (n) => (n == null ? '…' : n.toLocaleString(i18n.language, { maximumFractionDigits: 2 }));
  const selection = {
    source: progress.source,
    components: progress.order.map((key) => progress.components[key]),
    setTestId: progress.set?.testId,
  };
  return (
    <SkillResultLayout label={[label(purpose),data.submittedAt && new Date(data.submittedAt).toLocaleDateString(i18n.language)].filter(Boolean).join(" · ")} title={progress.set ? progress.title : label('overview')}>
      <div className={styles.topSection}>
        <section className={styles.cefrBox}>
          <h2 className={styles.cefrLabel}>{tr('estimate')}</h2>
          <div className={styles.cefrValue}>{result.overallCefr ?? (result.status==='WAITING_AI' ? '…' : null)}</div>
          <p role="status">{progress.endedEarly ? label('endedEarlyResult') : tr(result.status)}</p>
        </section>
        <section className={styles.resultBox}>
          <h2 className={styles.resultLabel}>{t('common.score')}</h2>
          {result.total.shown && (
            <p>
              {tr('total')} · {format(result.total.score)}/200
            </p>
          )}
          <p>
            {skill('GRAMMAR_VOCAB')} · {format(result.core.score)}/50
          </p>
          {result.levelAverage != null && (
            <p>
              {tr('average')} · {format(result.levelAverage)}
            </p>
          )}
          <details>
            <summary>{tr('rule')}</summary>
            <p>{tr('explain')}</p>
            {result.reasons.includes('CORE_REFERENCE_INSUFFICIENT') && (
              <p>{tr('CORE_REFERENCE_INSUFFICIENT')}</p>
            )}
          </details>
        </section>
      </div>
      {(error || paused) && (
        <p role="status">
          {error} <button onClick={refresh}>{tr('retry')}</button>
        </p>
      )}
      {retryError && <p role="alert">{retryError}</p>}
      <section className={layout.list}>
        {progress.order.map((key) => {
          const row = result.components.find((c) => c.component === key);
          if (!row)
            return (
              <article key={key}>
                <h2>{skill(key)}</h2>
                <p>{label('pending')}</p>
              </article>
            );
          const reason = result.reasons.find((r) => r.startsWith(key + '_'))?.slice(key.length + 1);
          const waiting = ['QUEUED', 'PROCESSING'].includes(row.gradingStatus);
          const href =
            '/' +
            sections[key][0] +
            '/result?attemptId=' +
            row.attemptId +
            '&fullTest=' +
            id +
            (purpose === 'PRACTICE' ? '&practice=true' : '');
          return (
            <article key={key}>
              <h2>{skill(key)}</h2>
              <p>
                {tr('score')} · {format(row.scaleScore)} / 50 {row.cefr && ' · ' + row.cefr}
              </p>
              <p>
                {row.startedAt && row.submittedAt && formatDuration(row.startedAt, row.submittedAt)}
                {row.expiresAt &&
                  Date.parse(row.submittedAt) >= Date.parse(row.expiresAt) &&
                  ' · ' + tr('timeout')}
              </p>
              <p>
                {waiting ? tr('WAITING_AI') : reason ? tr(reason) : tr('COMPLETE')}
                {row.adjustedByCore && ' · ' + tr('adjusted')}
              </p>
              <div>
                <Link to={href}>{label('result')}</Link> · <Link to={href + '&chat=1'}>{tr('chat')}</Link>
                {reason === 'AI_FAILED' && row.canRetry && (
                  <button disabled={Boolean(retrying)} onClick={() => retry(row)}>
                    {tr('retry')}
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </section>
      <div className={styles.actionRow}>
        <button className={styles.tryAgainBtn} onClick={() => setRetake(true)}>
          {tr('redo')}
        </button>
        <ResultBackButton to={listUrl(purpose)} />
      </div>
      {retake && <Confirmation purpose={purpose} selection={selection} close={() => setRetake(false)} />}
    </SkillResultLayout>
  );
}
