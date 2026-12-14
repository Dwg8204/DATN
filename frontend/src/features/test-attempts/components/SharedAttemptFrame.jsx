import { FullTestAttemptProvider, useFullTestPresentation } from '../../full-test/attempt/FullTestAttemptProvider';
import { useUiTranslation } from "../../../i18n/useUiTranslation.jsx";
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import TestLayout from '../../../components/layout/TestLayout.jsx';
import { useToast } from '../../../context/ToastContext.jsx';
import AttemptNavigationGuard from './AttemptNavigationGuard.jsx';
import { useAttemptTimer, useTestAttempt } from '../context/testAttemptContextStore.js';
import { formatRemainingTime } from '../utils/attemptTime.js';
import styles from './SharedAttemptFrame.module.css';
import AssessmentProgress from './AssessmentProgress.jsx';
import DictionaryPopover from '../../practice/components/DictionaryPopover.jsx';
import { useTranslation } from 'react-i18next';

const wait = milliseconds => new Promise(resolve => window.setTimeout(resolve, milliseconds));
const MAX_RECONCILIATION_CHECKS = 5;

export default function SharedAttemptFrame({ resultPath, testPathPrefix }) {
  const ui = useUiTranslation();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { showError } = useToast();
  const secondsLeft = useAttemptTimer();
  const { attemptId, attempt, flush, submit, abandon, reconcileSubmission, submissionState, approveNavigation, isNavigationApproved, isPractice } = useTestAttempt();
  const session = attempt?.fullTest;
  const presentation = useFullTestPresentation(session, secondsLeft);
  const overview = presentation?.afterSubmitPath;
  const exitTarget = presentation?.exitTarget;
  const exitMessage = presentation?.exitMessage;
  const [recoveryPaused, setRecoveryPaused] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const recoveryStartedRef = useRef(false);
  const leavingRef = useRef(false);
  const isExpired = (!isPractice && secondsLeft === 0) || (attempt?.status === 'IN_PROGRESS' && attempt?.canAnswer === false);
  const needsRecovery = attempt?.status === 'IN_PROGRESS' && (isExpired || submissionState === 'verifying');

  const retryRecovery = useCallback(() => {
    recoveryStartedRef.current = false;
    setRecoveryPaused(false);
    setRetryKey(current => current + 1);
  }, []);

  const submitBeforeExit = useCallback(async () => {
    leavingRef.current = true;
    try {
      if(exitTarget){if(!isPractice) await flush(); approveNavigation();return true;}
      const result = isPractice ? await abandon() : await submit({ expired: isExpired });
      if (result) approveNavigation();
      else leavingRef.current = false;
      return result;
    } catch (error) {
      leavingRef.current = false;
      throw error;
    }
  }, [exitTarget, flush, abandon, approveNavigation, isExpired, isPractice, submit]);

  const confirmHeaderExit = useCallback(async () => {
    const result = await submitBeforeExit();
    return result ? (exitTarget ?? '/') : false;
  }, [exitTarget, submitBeforeExit]);

  useEffect(() => {
    if (!isPractice && attempt?.status === 'SUBMITTED' && attemptId && !leavingRef.current && !isNavigationApproved()) {
      approveNavigation();
      navigate(overview || `${resultPath}?attemptId=${attemptId}${isExpired ? '&timedOut=true' : ''}`, { replace: true });
    }
  }, [overview, approveNavigation, attempt?.status, attemptId, isExpired, isNavigationApproved, isPractice, navigate, resultPath]);

  useEffect(() => {
    if (isPractice || !needsRecovery || recoveryPaused || recoveryStartedRef.current) return undefined;
    let cancelled = false;
    recoveryStartedRef.current = true;

    const recover = async () => {
      for (let index = 0; index < MAX_RECONCILIATION_CHECKS && !cancelled; index += 1) {
        try {
          const result = isExpired ? await submit({ expired: true }) : await reconcileSubmission();
          if (result || cancelled) return;
        } catch {
          // A failed request does not change the server-side submission state.
        }
        if (index < MAX_RECONCILIATION_CHECKS - 1 && !cancelled) {
          await wait(Math.min(1_000 * (2 ** index), 8_000));
        }
      }
      if (!cancelled) {
        recoveryStartedRef.current = false;
        setRecoveryPaused(true);
        showError(ui("Could not verify whether this test was submitted. Reconnect and try again."));
      }
    };
    void recover();
    return () => { cancelled = true; recoveryStartedRef.current = false; };
  }, [isExpired, isPractice, needsRecovery, reconcileSubmission, recoveryPaused, retryKey, showError, submit]);

  useEffect(() => {
    if (!needsRecovery) return undefined;
    window.addEventListener('online', retryRecovery);
    return () => window.removeEventListener('online', retryRecovery);
  }, [needsRecovery, retryRecovery]);

  const content = <>
    {['WRITING', 'SPEAKING'].includes(attempt?.component) && !recoveryPaused && ['submitting', 'verifying'].includes(submissionState) && <AssessmentProgress overlay attemptId={attemptId} submissionState={submissionState} />}
    <DictionaryPopover active={Boolean(isPractice && !attempt?.checkpoint && attempt?.status === 'IN_PROGRESS')} />
    <AttemptNavigationGuard
      active={attempt?.status === 'IN_PROGRESS'}
      attemptId={attemptId}
      testPathPrefix={testPathPrefix}
      onSubmitBeforeLeave={submitBeforeExit}
      approveNavigation={approveNavigation}
      isNavigationApproved={isNavigationApproved}
      message={exitMessage ?? (isPractice ? t('practice.exitMessage') : undefined)}
      confirmLabel={presentation?.exitLabel ?? (isPractice ? t('practice.leave') : ui("Submit and leave"))}
      backLabel={isPractice ? t('practice.stay') : ui("Stay in test")}
    />
    {needsRecovery && <div className={styles.recovery} role="status">
      <span>{recoveryPaused ? ui("Submission not verified. Your test is locked until its status is confirmed.")
        : ui("Checking the submitted test with the server…")}</span>
      {recoveryPaused && <button type="button" onClick={retryRecovery}>{ui("Try again")}</button>}
    </div>}
    <TestLayout headerProps={{
      timeRemaining: secondsLeft == null ? undefined : formatRemainingTime(secondsLeft),
      progressSlot:presentation?.progressSlot, exitMessage, exitLabel:presentation?.exitLabel,
      controlledTimer: true,
      showTimer: !isPractice || Boolean(attempt?.checkpoint),
      elapsedTimer: Boolean(attempt?.checkpoint),
      onConfirmExit: confirmHeaderExit,
      finalizingExpired: needsRecovery,
      exitMode: isPractice ? 'practice' : 'exam',
    }} />
  </>;
  return session ? <FullTestAttemptProvider session={session} presentation={presentation}>{content}</FullTestAttemptProvider> : content;
}
