import { useUiTranslation } from "../../../i18n/useUiTranslation.jsx";
import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../../services/api.js';
import { normalizeApiError } from '../../../services/apiError.js';
import styles from './SpeakingAiConsentGate.module.css';

export default function SpeakingAiConsentGate({ children, requireWhenDisabled = false }) {
  const ui = useUiTranslation();
  const [params] = useSearchParams();
  const attemptId = params.get('attemptId');
  const [state, setState] = useState({ id: null, data: null, error: '' });
  const { i18n } = useTranslation();
  const [accepted, setAccepted] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    setAccepted(false);
    if (!attemptId) return undefined;
    const controller = new AbortController();
    api.get(`/speaking-grading/${attemptId}/consent`, { signal: controller.signal, notifyOnError: false })
      .then(response => setState({ id: attemptId, data: response.data, error: '' }))
      .catch(error => {
        if (!controller.signal.aborted) setState({
          id: attemptId, data: null,
          error: normalizeApiError(error, ui("Unable to verify AI assessment consent.")).message
        });
      });
    return () => controller.abort();
  }, [attemptId]);
  if (!attemptId) return children;
  if (state.id !== attemptId) return <section className={styles.panel}>{ui("Checking Speaking assessment settings…")}</section>;
  if (state.error) return <section className={styles.panel} role="alert">{ui.error(state.error)}<button onClick={() => window.location.reload()}>{ui("Retry")}</button></section>;
  if (state.data?.consent || !state.data?.enabled && !requireWhenDisabled) return <>
    {!state.data?.enabled && <p className={styles.disabled}>{ui("Speaking AI assessment is not enabled. Submitted recordings are saved without simulated scores.")}</p>}
    {children}
  </>;
  if (!state.data?.enabled) return <p className={styles.panel}>{ui("Speaking AI assessment is currently disabled.")}</p>;
  async function confirm() {
    setSaving(true);
    try {
      const response = await api.post(`/speaking-grading/${attemptId}/consent`, {
        confirmedAdult: accepted, accepted, policyVersion: state.data.policyVersion,
      }, { notifyOnError: false });
      setState({ id: attemptId, data: response.data, error: '' });
    } catch (error) { setState(previous => ({ ...previous, error: normalizeApiError(error, ui("Unable to save consent.")).message })); }
    finally { setSaving(false); }
  }
  return <section className={styles.panel} aria-label={ui("Consent to Speaking AI assessment")}>
    <p>{i18n.language.startsWith('vi')
      ? 'Chúng tôi sẽ ghi âm và sử dụng giọng nói của bạn để đánh giá kết quả, hãy tích nếu bạn đồng ý.'
      : 'We will record and use your voice to assess your performance. Tick the box if you are agree.'}</p>
    <label><input type="checkbox" checked={accepted} disabled={saving}
      onChange={event => setAccepted(event.target.checked)} />{' '}
      {i18n.language.startsWith('vi')
        ? 'Tôi đồng ý gửi bản ghi âm để chấm bài.'
        : 'I agree to submit my recording for assessment.'}
    </label>
    <button type="button" disabled={!accepted || saving} onClick={confirm}>{saving ? ui("Saving…") : ui("Agree and continue")}</button>
    <a href={params.get('practice') === 'true' ? '/speaking/practice' : '/speaking/tests'}>{ui("Decline — go back")}</a>
  </section>;
}
