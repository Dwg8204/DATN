import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Target, ClipboardCheck, CalendarDays, TrendingUp, X } from 'lucide-react';
import AssistantPet from '../../ai-chatbot/components/AssistantPet';
import LearningGoalSettings from './LearningGoalSettings';
import AbilityAssessmentCard from './AbilityAssessmentCard';
import styles from './OnboardingDialog.module.css';

const icons = [Target, ClipboardCheck, CalendarDays, TrendingUp];
const roadCurve = 'M-15 70 C36 45 58 18 105 25 S245 54 315 54 S458 25 525 25 S667 54 735 54 Q790 54 855 20';
export default function OnboardingDialog({ step, setStep, close, profile, onCreated, never, setNever }) {
  const { t } = useTranslation();
  const dialog = useRef(null);
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  const title = { welcome: 'welcome', form: 'set', placement: 'placement', skills: 'choose' }[step];
  return createPortal(<dialog ref={dialog} className={styles.dialog} aria-labelledby="onboard-title"
    onCancel={e => { e.preventDefault(); close(); }}>
    <header><AssistantPet /><div><h2 id="onboard-title">{t('onboard.' + title)}</h2>
      {step === 'welcome' && <p>{t('onboard.intro')}</p>}</div>
      <button type="button" aria-label={t('onboard.close')} onClick={close}><X /></button></header>
    {step === 'welcome' && <ol className={styles.steps}>
      <svg aria-hidden="true" viewBox="0 0 840 90" preserveAspectRatio="none" fill="none">
        <path d={roadCurve} stroke="#95845a" strokeWidth="28"/>
        <path d={roadCurve} stroke="#394350" strokeWidth="21"/>
        <path d={roadCurve} stroke="white" strokeWidth="2.5" strokeDasharray="11 9"/>
      </svg>
      {icons.map((Icon,i)=><li key={i}><i><Icon size={24}/></i><strong>{i+1}. {t('onboard.steps.'+i+'.title')}</strong><p>{t('onboard.steps.'+i+'.text')}</p></li>)}
    </ol>}
    {step === 'form' && <LearningGoalSettings onCreated={onCreated}/>}
    {step === 'placement' && <p className={styles.detail}>{t('onboard.placementText')}</p>}
    {step === 'skills' && <AbilityAssessmentCard profile={profile} allowReassessment/>}
    {['welcome','placement'].includes(step) && <footer>
      {setNever && <label><input type="checkbox" checked={never} onChange={e=>setNever(e.target.checked)}/> {t('onboard.never')}</label>}
      <button type="button" onClick={close}>{t('onboard.later')}</button>
      <button type="button" className={styles.primary} onClick={()=>setStep(step==='welcome'?'form':'skills')}>{t(step==='welcome'?'onboard.set':'onboard.choose')} →</button>
    </footer>}
  </dialog>,document.body);
}
