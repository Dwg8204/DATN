import SpeakingConsentForm from '../features/module-speaking/components/SpeakingConsentForm.jsx';
import api from '../services/api.js';
import { useUiTranslation } from "../i18n/useUiTranslation.jsx";
import React from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import styles from './IntroductionPage.module.css';
import { testAttemptsApi } from '../features/test-attempts/services/testAttemptsApi';
import { resumePartFromAttempt } from '../features/writing/utils/writingAttemptPaper';
import { useToast } from '../context/ToastContext';
import { getApiError } from '../services/apiError';

const skillConfigs = {
  reading: {
    title: 'APTIS GENERAL READING',
    time: 'Time: 35 min',
    instructions: 'Answer all the questions.\nYou can change your answers at any time during the test.',
    information:
      'This test consists of 4 parts.\nThe tasks become more difficult as the test progresses.\nThe test clock will show you when there are 10 minutes and 5 minutes remaining.',
  },
  listening: {
    title: 'APTIS GENERAL LISTENING',
    time: 'Time: 40 min',
    instructions: 'Answer all the questions.\nYou can change your answers at any time during the test.',
    information:
      'There are 17 tasks and a total of 20 different recordings in this test.\nThere are four parts to the test.\nTo listen, just click on the Play button.\nYou can hear each recording twice.\nEach question carries one mark.',
  },
  writing: {
    title: 'APTIS GENERAL WRITING',
    time: 'Time: 50 min',
    instructions: 'Answer all the questions.\nYou can change your answers at any time during the test.',
    information:
      'This test consists of 4 parts.\nThe tasks become more difficult as the test progresses.\nThe test clock will show you when there are 10 minutes and 5 minutes remaining.',
  },
  speaking: {
    title: 'APTIS GENERAL SPEAKING',
    time: 'Time: 12 min',
    instructions: 'Ensure your headphones and camera are working properly before starting.\nPlease note that you will not be able to go back to a previous section of the test.\nMake sure to answer each question carefully.',
    information:
      'In the APTIS Speaking test, you will have a 12-minute discussion with our AI examiner.\nThis discussion will be interactive and as close to a real conversation as possible.\nA visible timer will indicate the remaining time for each part of the test.',
  },
  'grammar-vocab': {
    title: 'APTIS GENERAL GRAMMAR & VOCABULARY',
    time: 'Time: 25 min',
    instructions: 'Answer all the questions.\nYou can change your answers at any time during the test.',
    information:
      'This test consists of 2 parts.\nPart 1 focuses on grammar and Part 2 focuses on vocabulary.\nThe test clock will show you when there are 10 minutes and 5 minutes remaining.',
  }
};

const readingModeConfigs = {
  part1: {
    title: 'APTIS GENERAL READING - PART 1',
    time: 'Time: 5 min',
    instructions: 'Read the short text. Choose a word from the list to complete the text.',
    information: 'This part consists of 1 short letter with 5 gaps. Choose the correct word for each gap.'
  },
  part2: {
    title: 'APTIS GENERAL READING - PART 2',
    time: 'Time: 6 min',
    instructions: 'The sentences below are from a report. Put the sentences in the right order.',
    information: 'This part consists of 1 short text split into 6 sentences. Put them in the correct order.'
  },
  part3: {
    title: 'APTIS GENERAL READING - PART 3',
    time: 'Time: 10 min',
    instructions: 'Read the opinions of four people and match them to the statements.',
    information: 'This part consists of 4 short texts from 4 people. Match the 7 statements to the correct speakers.'
  },
  part4: {
    title: 'APTIS GENERAL READING - PART 4',
    time: 'Time: 14 min',
    instructions: 'Read the passage. Choose a heading for each numbered paragraph.',
    information: 'This part consists of a long text with 7 paragraphs. Select the best heading for each paragraph from the 7 options.'
  },
  full: {
    title: 'APTIS GENERAL READING',
    time: 'Time: 35 min',
    instructions: 'Answer all the questions.\nYou can change your answers at any time during the test.',
    information: 'This test consists of 4 parts.\nThe tasks become more difficult as the test progresses.\nThe test clock will show you when there are 10 minutes and 5 minutes remaining.'
  }
};

export function IntroductionActions({ note, onAction, disabled, children }) {
  return <footer className={styles.actionBlock}>
    {note && <span className={styles.warning}>{note}</span>}
    <button className={styles.startBtn} onClick={onAction} disabled={disabled}>
      <span className={styles.startBtnText}>{children}</span>
    </button>
  </footer>;
}

export default function IntroductionPage({
  title,
  time,
  instructions,
  information,
  warningText = "Do not click 'Start test' until you are told to do so.",
  startButtonText = 'Start test',
  onStartTest,
}) {
  const ui = useUiTranslation();
  const navigate = useNavigate();
  const { skill } = useParams();
  const [searchParams] = useSearchParams();
  const { showError } = useToast();
  const mode = searchParams.get('mode') || 'full';

  // Use props first, then fall back to skill config from URL params
  let config = skillConfigs[skill] || skillConfigs.reading;
  if (skill === 'reading' && readingModeConfigs[mode]) {
    config = readingModeConfigs[mode];
  }

  const finalTitle = title || config.title;
  const finalTime = time || config.time;
  const finalInstructions = instructions || config.instructions;
  const finalInformation = information || config.information;

  const [isStarting, setIsStarting] = React.useState(false);

  const [policy, setPolicy] = React.useState(null);
  const [policyRetry, setPolicyRetry] = React.useState(0);
  const speakingAttempt = React.useRef(null);
  const testId = searchParams.get('testId') || '1';
  React.useEffect(() => {
    if (skill !== 'speaking') return;
    const controller = new AbortController();
    setPolicy(null);
    api.get('/speaking-grading/consent-policy', { signal: controller.signal, notifyOnError: false })
      .then(({ data }) => { if (!controller.signal.aborted) setPolicy(data); })
      .catch(error => {
        if (controller.signal.aborted) return;
        // Older servers expose the policy through the attempt-specific endpoint.
        setPolicy(error.response?.status === 404 ? { checkOnStart: true } : { error: true });
      });
    return () => controller.abort();
  }, [skill, policyRetry]);

  const handleStartTest = async () => {
    if (isStarting) return;
    try {
      setIsStarting(true);
      if (onStartTest) {
        onStartTest();
      } else if (skill) {


        if (skill === 'grammar-vocab') {
          const started = await testAttemptsApi.start({ testId, attemptId: crypto.randomUUID(), mode });
          const actualMode = started.paper?.mode ?? mode;
          const firstPart = actualMode === 'full' ? 'part1' : actualMode;
          const params = new URLSearchParams({ testId, attemptId: started.attemptId });
          if (actualMode === 'full') params.set('isFull', 'true');
          navigate(`/${skill}/test/${firstPart}?${params.toString()}`);
        } else if (skill === 'listening') {
          const started = await testAttemptsApi.start({ testId, attemptId: crypto.randomUUID(), mode });
          const actualMode = started.paper?.mode ?? mode;
          const attemptId = started.attemptId;
          const params = new URLSearchParams({ attemptId });
          if (testId) params.set('testId', testId);

          if (actualMode === 'full') {
            navigate(`/${skill}/test/part1?${params.toString()}`);
          } else {
            navigate(`/${skill}/test/${actualMode}?${params.toString()}`);
          }
        } else if (skill === 'reading') {
          const started = await testAttemptsApi.start({ testId, attemptId: crypto.randomUUID(), mode });
          const firstPart = started.paper?.mode === 'full' ? 'part1' : started.paper?.mode ?? mode;
          navigate(`/reading/test/${firstPart}?${new URLSearchParams({ testId, attemptId: started.attemptId }).toString()}`);
        } else if (skill === 'writing') {
          const started = await testAttemptsApi.start({ testId, attemptId: crypto.randomUUID(), mode });
          const actualMode = started.paper?.mode ?? mode;
          const firstPart = resumePartFromAttempt(started, actualMode);
          const params = new URLSearchParams({ testId, attemptId: started.attemptId });
          navigate(`/writing/test/${firstPart}?${params.toString()}`);
        } else if (skill === 'speaking') {
          const key = JSON.stringify([testId, mode]);
          if (speakingAttempt.current?.key !== key) {
            speakingAttempt.current = { key, id: crypto.randomUUID() };
          }
          const started = await testAttemptsApi.start({ testId, attemptId: speakingAttempt.current.id, mode });
          const consentPath = `/speaking-grading/${started.attemptId}/consent`;
          const settings = policy?.checkOnStart ? (await api.get(consentPath)).data : policy;
          if (settings?.enabled && !settings.consent) {
            await api.post(consentPath, {
              accepted: true, confirmedAdult: true, policyVersion: settings.policyVersion,
            });
          }
          const firstPart = started.paper?.mode === 'full' ? 'part1' : started.paper?.mode ?? mode;
          navigate(`/speaking/test/${firstPart}?${new URLSearchParams({ testId, attemptId: started.attemptId }).toString()}`);
        }
      }
    } catch (e) {
      showError(getApiError(e, ui("Unable to start this test. Please try again.")));
    } finally {
      setIsStarting(false);
    }
  };

  return (
    <div className={styles.wrapper}>
      <div className={styles.card}>
        <div className={styles.cardContent}>
          {/* Title & Time */}
          <div className={styles.titleBlock}>
            <div className={styles.titleWrap}>
              <span className={styles.title}>{ui(finalTitle)}</span>
            </div>
            <span className={styles.time}>{ui(finalTime)}</span>
          </div>

          {/* Instructions */}
          <div className={styles.infoBlock}>
            <span className={styles.infoTitle}>{ui("INSTRUCTIONS TO CANDIDATES")}</span>
            <span className={styles.infoText}>
              {finalInstructions.split('\n').map((line, i) => (
                <span key={i}>
                  {ui(line)}
                  {i < finalInstructions.split('\n').length - 1 && <br />}
                </span>
              ))}
            </span>
          </div>

          {/* Information */}
          <div className={styles.infoBlockWide}>
            <span className={styles.infoTitle}>{ui("INFORMATION FOR CANDIDATES")}</span>
            <span className={styles.infoTextWide}>
              {finalInformation.split('\n').map((line, i) => (
                <span key={i}>
                  {ui(line)}
                  {i < finalInformation.split('\n').length - 1 && <br />}
                </span>
              ))}
            </span>
          </div>
        </div>

        {/* Action */}
        {skill === 'speaking' && !policy ? <p>{ui("Checking Speaking assessment settings…")}</p>
          : skill === 'speaking' && policy?.error ? <button onClick={() => setPolicyRetry(value => value + 1)}>{ui("Retry")}</button>
          : skill === 'speaking' && (policy?.enabled || policy?.checkOnStart) ? <SpeakingConsentForm inline saving={isStarting}
              onAgree={handleStartTest} onDecline={() => navigate('/speaking/tests')} />
          : <IntroductionActions note={ui(warningText)} onAction={handleStartTest} disabled={isStarting}>
          {isStarting ? ui("Starting...") : ui(startButtonText)}
        </IntroductionActions>}
      </div>
    </div>
  );
}
