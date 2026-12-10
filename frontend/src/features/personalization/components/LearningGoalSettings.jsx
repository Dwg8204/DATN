import { useEffect, useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import ConfirmModal from '../../../components/common/ConfirmModal';
import { personalizationApi as api } from '../services/personalizationApi';
import { LEGACY_GOAL_KEY, readLegacyGoal } from '../services/legacyGoal';
import styles from './Personalization.module.css';
import ui from './LearningSurfaces.module.css';
import { useToast } from '../../../context/ToastContext';
import { useAuth } from '../../../context/AuthContext';
import { resetReminderDay } from '../services/onboardingReminder';

export default function LearningGoalSettings({ onCreated } = {}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { showSuccess, showError } = useToast();
  const [searchParams] = useSearchParams();
  const disableEmailRequested = searchParams.get('disableReminderEmail') === '1';
  const disableReportRequested = searchParams.get('disableReportEmail') === '1';
  const [state, setState] = useState(null);
  const [form, setForm] = useState({ targetCefr: 'B2', targetTests: 40, durationDays: 30 });
  const [preferences, setPreferences] = useState(null);
  const [history, setHistory] = useState({ items: [], page: 1, hasMore: false });
  const [legacy, setLegacy] = useState(() => readLegacyGoal(window.localStorage));
  const [confirmation, setConfirmation] = useState(null);
  const [busy, setBusy] = useState(false);
  const [ability,setAbility]=useState(null);
  const targetEdited=useRef(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (preferences && (disableEmailRequested || disableReportRequested)) document.getElementById('learning-preferences')?.scrollIntoView();
  }, [preferences, disableEmailRequested, disableReportRequested]);
  const load = async () => {
    const [current, settings, previous] = await Promise.all([api.goal(), api.preferences(), api.history(1)]);
    setState(current); setPreferences(settings); setHistory(previous);
    if (current.goal) setForm(({ targetCefr, targetTests, durationDays }) => ({ targetCefr: current.goal.targetCefr ?? targetCefr, targetTests: current.goal.targetTests ?? targetTests, durationDays: current.goal.durationDays ?? durationDays }));
  };
  useEffect(() => { let mounted = true; Promise.all([api.goal(), api.preferences(), api.history(1)]).then(([current, settings, previous]) => {
    if (!mounted) return;
    setState(current); setPreferences(settings); setHistory(previous);
    if (current.goal) setForm({ targetCefr: current.goal.targetCefr, targetTests: current.goal.targetTests, durationDays: current.goal.durationDays });
  }).catch(() => { if (mounted) setError(t('personalization.loadFailed')); }); return () => { mounted = false; }; }, [t]);

  const run = async action => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      await action();
      setConfirmation(null);
      showSuccess(t('personalization.saved'));
      if (onCreated && action !== load) return;
      try { await load(); }
      catch { setError(t('personalization.refreshAfterSaveFailed')); }
    }
    catch (err) {
      const message = t(err.response?.data?.error?.code === 'GOAL_PACE_TOO_HIGH' ? 'personalization.paceTooHigh' : err.response?.status === 409 ? 'personalization.conflict' : 'personalization.saveFailed');
      setError(message);
      showError(message);
    }
    finally { setBusy(false); }
  };
  useEffect(()=>{if(!state)return;let active=true;api.ability().then(profile=>{if(!active)return;setAbility(profile);if(!state.goal && !targetEdited.current && profile.suggestedTargetCefr)setForm(form=>({...form,targetCefr:profile.suggestedTargetCefr}));}).catch(()=>{});return()=>{active=false};},[state]);
  const goal = state?.goal;
  const saveGoal = event => {
    event.preventDefault();
    if(form.targetTests > 3 * form.durationDays){setError(t('personalization.paceTooHigh'));return;}
    if (goal) setConfirmation({ kind: 'replace', action: () => api.replace({ ...form, goalId: goal.id }) });
    else void run(async () => { await api.create(form); onCreated?.(); });
  };
  const importGoal = () => setConfirmation({ kind: 'import', action: async () => {
    await api.create(legacy);
    window.localStorage.removeItem(LEGACY_GOAL_KEY);
    setLegacy(null);
    onCreated?.();
  } });

  return <section className={`${styles.card} ${ui.settings}`} aria-busy={busy}>
    <h2>{t('personalization.title')}</h2>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {!state ? <button onClick={() => run(load)} disabled={busy}>{t('personalization.reload')}</button> : <>
      {goal && <p>{t('personalization.goalSummary', { ...goal })} <span className={styles.muted}>({goal.timezone})</span></p>}
      {!goal && legacy && <div><p>{t('personalization.legacy')}</p><button onClick={importGoal} disabled={busy}>{t('personalization.import')}</button></div>}
      {ability && <><p>{t('personalization.bandEstimate')}: {ability.overall.band ?? t('personalization.insufficient')}</p>{!ability.placement.complete && <p role="status">{t('personalization.placement.goalWarning')}</p>}</>}
      <div className={ui.settingsColumns}><form onSubmit={saveGoal}>
        <div className={styles.fields}>
          <label className={styles.field}>{t('goal.targetBand')}<select value={form.targetCefr} onChange={e => { targetEdited.current=true; setForm({ ...form, targetCefr: e.target.value }); }}>{['A1', 'A2', 'B1', 'B2', 'C'].map(band => <option key={band}>{band}</option>)}</select></label>
          <label className={styles.field}>{t('goal.totalTests')}<input type="number" required min="1" max="500" value={form.targetTests} onChange={e => setForm({ ...form, targetTests: Number(e.target.value) })} /></label>
          <label className={styles.field}>{t('personalization.days')}<input type="number" required min="3" max="180" value={form.durationDays} onChange={e => setForm({ ...form, durationDays: Number(e.target.value) })} /></label>
        </div>
        <div className={styles.actions}>
          <button disabled={busy} type="submit">{t(goal ? 'personalization.replace' : 'goal.save')}</button>
          {goal && <button type="button" disabled={busy} onClick={() => setConfirmation({ kind: 'cancel', action: async () => {
            await api.cancel(goal.id);
            resetReminderDay(user?.id);
          } })}>{t('personalization.cancel')}</button>}
          {goal?.canFinish && <button type="button" disabled={busy} onClick={() => setConfirmation({ kind: 'finish', action: () => api.finish(goal.id) })}>{t('personalization.finish')}</button>}
        </div>
      </form>
      {!onCreated && preferences && <form id="learning-preferences" onSubmit={e => { e.preventDefault(); void run(() => api.savePreferences(preferences)); }}>
        <h3>{t('personalization.preferences')}</h3>
        <p className={styles.muted}>{t('personalization.reminderHelp')}</p>
        {disableEmailRequested && (preferences.emailReminderEnabled
          ? <button type="button" disabled={busy} onClick={() => run(() => api.savePreferences({ ...preferences, emailReminderEnabled: false }))}>{t('personalization.disableReminderEmail')}</button>
          : <p role="status">{t('personalization.reminderEmailDisabled')}</p>)}
        {disableReportRequested && (preferences.emailReportEnabled
          ? <button type="button" disabled={busy} onClick={() => run(() => api.savePreferences({ ...preferences, emailReportEnabled: false }))}>{t('personalization.disableReportEmail')}</button>
          : <p role="status">{t('personalization.reportEmailDisabled')}</p>)}
        {['reminderEnabled', 'emailReminderEnabled', 'emailReportEnabled'].map(key => <label key={key} className={styles.check}><input type="checkbox" checked={preferences[key]} onChange={e => setPreferences({ ...preferences, [key]: e.target.checked })} />{t(`personalization.${key}`)}</label>)}
        <label className={styles.field}>{t('personalization.reminderTime')}<input type="time" required value={preferences.reminderTime} onChange={e => setPreferences({ ...preferences, reminderTime: e.target.value })} /></label>
        <div className={styles.actions}><button disabled={busy}>{t('personalization.savePreferences')}</button></div>
      </form>}
      </div>
      {!onCreated && <><h3>{t('personalization.history')}</h3>
      {!history.items.length && <p>{t('personalization.noHistory')}</p>}
      <ul className={styles.history}>{history.items.map(item => <li key={item.id}>{t('personalization.goalSummary', item)} · {t(`personalization.lifecycle.${item.status}`)}</li>)}</ul>
      {history.hasMore && <button disabled={busy} onClick={async () => { setBusy(true); try { const next = await api.history(history.page + 1); setHistory({ ...next, items: [...history.items, ...next.items] }); } catch { setError(t('personalization.loadFailed')); } finally { setBusy(false); } }}>{t('personalization.more')}</button>}
      </>}
    </>}
    {confirmation && <ConfirmModal title={t(`personalization.${confirmation.kind}`)} message={t(`personalization.confirm.${confirmation.kind}`)} busy={busy} confirmText={t('personalization.confirmAction')} cancelText={t('personalization.back')} onConfirm={() => run(confirmation.action)} onCancel={() => setConfirmation(null)} />}
  </section>;
}
