import SkillIcon from '../../../components/common/SkillIcon';
import { useTranslation } from 'react-i18next';
import { AttemptPresentation } from '../../../context/AttemptPresentation';
import { useTestAttempt } from '../../test-attempts/context/testAttemptContextStore';
import styles from './FullTestProgressStrip.module.css';

export function FullTestProgressStrip({ session, remaining }) {
  const { t } = useTranslation();
  return <div className={styles.strip}><strong>{t('common.part',{number:session.position})}/{session.order.length}</strong><span className={styles.srOnly} aria-live="polite">{[300,60,0].includes(remaining)?t('test.timeRemaining')+' '+Math.floor(remaining/60)+':00':''}</span><span className={styles.currentSkill}>{t('fullTestAdmin.'+session.order[session.position-1])}</span><ol className={styles.steps} aria-label={t('nav.fullTest')}>
    {session.order.map((skill,index) => <li key={skill} aria-label={t("fullTestAdmin."+skill)} data-completed={session.completed.includes(skill)} aria-current={index+1 === session.position ? 'step' : undefined}>
      <SkillIcon component={skill} size={16}/><span>{session.completed.includes(skill) ? '✓ ' : index+1+' '}{t('fullTestAdmin.'+skill)}</span>
    </li>)}
  </ol></div>;
}

export function useFullTestPresentation(session, remaining) {
  const {t} = useTranslation();
  if (!session) return null;
  const path = '/full-test/session/'+session.sessionId;
  return {
    afterSubmitPath: path, exitTarget: path+'?overview=1', exitLabel:t('fullTest.exit'),
    exitMessage:t(session.purpose==='PRACTICE'?'fullTest.leavePractice':'fullTest.leaveExam'),
    progressSlot:<FullTestProgressStrip session={session} remaining={remaining}/>,
  };
}

export function FullTestAttemptProvider({session,presentation,children}) {
  const {t} = useTranslation();
  const {answers,paper} = useTestAttempt();
  const missing=(paper?.items ?? []).filter(({key}) => !answers[key] || (answers[key].kind==='TEXT' && !answers[key].text?.trim())).length;
  const submitLabel=t('fullTest.'+(session.isFinal?'finishAll':'submitSection'));
  return <AttemptPresentation.Provider value={{submitLabel,submitMessage:t('fullTest.unanswered',{count:missing}),afterSubmitPath:presentation.afterSubmitPath}}>
    {children}
  </AttemptPresentation.Provider>;
}
