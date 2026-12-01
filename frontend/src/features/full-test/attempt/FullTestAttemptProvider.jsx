import { useTranslation } from 'react-i18next';
import { AttemptPresentation } from '../../../context/AttemptPresentation';
import { useTestAttempt } from '../../test-attempts/context/testAttemptContextStore';
import styles from './FullTestProgressStrip.module.css';

export function FullTestProgressStrip({ session }) {
  const { t } = useTranslation();
  return <ol className={styles.steps} aria-label={t('nav.fullTest')}>
    {session.order.map((skill,index) => <li key={skill} aria-current={index+1 === session.position ? 'step' : undefined}>
      {session.completed.includes(skill) ? '✓' : index+1} {t('fullTestAdmin.'+skill)}
    </li>)}
  </ol>;
}

export function useFullTestPresentation(session, component) {
  const {t} = useTranslation();
  if (!session) return null;
  const path = '/full-test/session/'+session.sessionId;
  return {
    afterSubmitPath: path, exitTarget: path+'?overview=1', exitLabel:t('fullTest.exit'),
    exitMessage:t(session.purpose==='PRACTICE'?'fullTest.leavePractice':'fullTest.leaveExam'),
    testTakerId:t('nav.fullTest')+' · '+t('fullTestAdmin.'+component),
    progressSlot:<FullTestProgressStrip session={session}/>,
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
