import {FileText,MessageCircle} from 'lucide-react';
import InfoTooltip from '../../components/common/InfoTooltip';
import { useAskAssistant } from '../ai-chatbot/services/useAskAssistant';
import SkillIcon from '../../components/common/SkillIcon';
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
  const askAssistant = useAskAssistant();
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
          <div className={layout.bandScale}>{['A1','A2','B1','B2','C'].map(band=><span key={band} aria-current={band===result.overallCefr?'true':undefined}>{band}</span>)}</div><div className={styles.cefrValue}>{result.overallCefr ?? (result.status==='WAITING_AI' ? <span className={layout.spinner}/> : null)}</div>
          <p role="status">{progress.endedEarly ? label('endedEarlyResult') : tr(result.status)}</p>
        </section>
        <section className={styles.resultBox}>
          <h2 className={styles.resultLabel}>{t('common.score')}</h2>
          {result.total.shown && (
            <p>
              {tr('total')} · <strong className={layout.totalScore}>{format(result.total.score)}/200</strong>
            </p>
          )}
          {result.components.filter(row => row.component !== 'GRAMMAR_VOCAB').map(row => <div className={layout.scoreRow} key={row.component}>
            <span>{skill(row.component)} · {format(row.scaleScore)}/50</span>
            <div className={layout.scoreTrack}><progress aria-label={skill(row.component)} value={row.scaleScore ?? 0} max="50"/>{data.cutScores?.[row.component]?.map(cut => <i aria-hidden="true" key={cut} style={{left:cut*2+'%'}}/>)}</div>
          </div>)}
          <p>
            {skill('GRAMMAR_VOCAB')} ({tr('coreSeparate')}) · {format(result.core.score)}/50
          </p>
          {result.levelAverage != null && (
            <p>
              {tr('average')} · {format(result.levelAverage)} → {result.overallCefr}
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
      <section className={layout.list} role="table" aria-label={label('result')}><div role="row" className={layout.tableHead}>{['history.skill','common.score','history.cefr','history.duration','history.status','history.actions'].map(key=><strong role="columnheader" key={key}>{t(key,{defaultValue:key.split('.')[1]})}</strong>)}</div>
        {progress.order.filter(key=>!progress.endedEarly || result.components.some(c=>c.component===key)).map((key) => {
          const row = result.components.find((c) => c.component === key);
          if (!row)
            return (
              <article role="row" key={key}>
                <h2><SkillIcon component={key}/> {skill(key)}</h2>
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
            (purpose === 'PRACTICE' ? '&practice=true' : '');
          return (
            <article role="row" key={key}>
              <h2><SkillIcon component={key}/> {skill(key)}</h2>
              <p>
                <progress aria-label={skill(key)} max="50" value={row.scaleScore??0}/> {tr('score')} · {format(row.scaleScore)} / 50
              </p>
              <p role="cell">{row.cefr ?? "…"}</p><p>
                {row.startedAt && row.submittedAt && formatDuration(row.startedAt, row.submittedAt)}
                {row.expiresAt &&
                  Date.parse(row.submittedAt) >= Date.parse(row.expiresAt) &&
                  ' · ' + tr('timeout')}
              </p>
              <p>
                {waiting ? tr('WAITING_AI') : reason ? tr(reason) : tr('COMPLETE')}
                {row.adjustedByCore && <span>{tr('adjusted')} <InfoTooltip label={tr('adjusted')} text={tr('explain')}/></span>}
              </p>
              <div className={layout.actions}>
                <Link to={href}><FileText size={14}/> {label('result')}</Link><button type="button" onClick={() => askAssistant(t('chat.skillResultQuestion', { skill: skill(key) }), { href })}><MessageCircle size={14}/> {tr('chat')}</button>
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
      <div className={layout.resultActions}>
        <button className={styles.tryAgainBtn} onClick={() => setRetake(true)}>
          {tr('redo')}
        </button>
        <ResultBackButton to={listUrl(purpose)} />
      </div>
      {retake && <Confirmation purpose={purpose} selection={selection} close={() => setRetake(false)} />}
    </SkillResultLayout>
  );
}
