import { useAttemptPresentation } from '../../../context/AttemptPresentation';
import { useUiTranslation } from "../../../i18n/useUiTranslation.jsx";
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import InstructionBlock from '../../../components/common/InstructionBlock.jsx';
import RichTextContent from '../../../components/common/RichTextContent.jsx';
import TestFooter from '../../../components/layout/TestFooter.jsx';
import MockAudioRecorder from '../../../components/shared/MockAudioRecorder/MockAudioRecorder.jsx';
import SubmitModal from '../../../components/shared/SubmitModal/SubmitModal.jsx';
import PracticeAnswerReveal from '../../practice/components/PracticeAnswerReveal.jsx';
import { AttemptPageState, SaveIndicator } from '../../test-attempts/components/AttemptPageState.jsx';
import { useTestAttempt } from '../../test-attempts/context/testAttemptContextStore.js';
import styles from './SpeakingPartPage.module.css';
import { useToast } from '../../../context/ToastContext.jsx';
import { attemptMediaApi } from '../../test-attempts/services/attemptMediaApi.js';
import { getApiError } from '../../../services/apiError.js';
import useUrlQueryState, { queryParam } from '../../../hooks/useUrlQueryState.js';
import useSpeakingNarration from '../hooks/useSpeakingNarration.js';

const RECORD_SECONDS = { 1: 30, 2: 45, 3: 45, 4: 120 };
const TITLES = {
  1: 'Answer three questions about yourself',
  2: 'Describe a picture and give reasons',
  3: 'Compare two pictures and explain your opinion',
  4: 'Speak on a given topic',
};
const QUESTION_QUERY_SCHEMA = { question: queryParam.positiveInt(1) };

export default function SpeakingPartPage({ partNumber }) {
  const { afterSubmitPath, submitLabel, submitMessage } = useAttemptPresentation();
  const ui = useUiTranslation();
  const navigate = useNavigate();
  const { showError } = useToast();
  const [searchParams] = useSearchParams();
  const { attemptId, paper, answers, loading, loadError, saveStatus, isPractice,
    setAnswer, flush, submit, approveNavigation } = useTestAttempt();
  const [urlState, setUrlState] = useUrlQueryState(QUESTION_QUERY_SCHEMA);
  const [recording, setRecording] = useState(false);
  const [finished, setFinished] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(RECORD_SECONDS[partNumber]);
  const [showSubmit, setShowSubmit] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [preparingRecording, setPreparingRecording] = useState(false);
  const timerRef = useRef(null);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const part = paper?.parts?.[String(partNumber)];
  const questions = useMemo(() => {
    if (!part) return [];
    if (partNumber === 4) return [{ key: part.responseKey, text: part.topic, prompts: part.questions }];
    return part.questions ?? [];
  }, [part, partNumber]);
  const currentIndex = Math.min(Math.max(0, urlState.question - 1), Math.max(0, questions.length - 1));
  const setCurrentIndex = next => setUrlState(currentState => {
    const currentValue = Math.min(Math.max(0, currentState.question - 1), Math.max(0, questions.length - 1));
    const index = typeof next === 'function' ? next(currentValue) : next;
    return { question: Math.min(Math.max(0, index), Math.max(0, questions.length - 1)) + 1 };
  });
  const current = questions[currentIndex];
  const isFull = paper?.mode === 'full';
  const narration = useSpeakingNarration({ attemptId, partNumber, question: current,
    questionIndex: currentIndex, questionCount: questions.length, testTitle: paper?.title,
    instruction: `${TITLES[partNumber]}. Record your response when you are ready.`,
    enabled: !loading && !preparingRecording && !recording && !uploading && !showSubmit });

  useEffect(() => () => {
    window.clearInterval(timerRef.current);
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
    streamRef.current?.getTracks().forEach(track => track.stop());
  }, []);
  useEffect(() => {
    window.clearInterval(timerRef.current);
    setRecording(false);
    setFinished(Boolean(current?.key && answers[current.key]));
    setSecondsLeft(RECORD_SECONDS[partNumber]);
  }, [answers, current?.key, partNumber]);

  if (loading || loadError) return <AttemptPageState loading={loading} error={loadError} />;
  if (!part || !current) return <AttemptPageState error={ui("Part {{value0}} is not included in this test.", {value0:(partNumber)})} />;

  const finishRecording = () => {
    window.clearInterval(timerRef.current);
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
  };
  const startRecording = async () => {
    if (uploading || recording || narration.speaking || preparingRecording) return;
    setPreparingRecording(true);
    narration.stop();
    try {
      if (!window.MediaRecorder) throw new Error('This browser does not support audio recording.');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const preferred = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']
        .find(type => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, preferred ? { mimeType: preferred } : undefined);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = event => { if (event.data.size) chunksRef.current.push(event.data); };
      recorder.onstop = async () => {
        setRecording(false);
        stream.getTracks().forEach(track => track.stop());
        setUploading(true);
        try {
          const type = recorder.mimeType || 'audio/webm';
          const blob = new Blob(chunksRef.current, { type });
          const extension = type.includes('ogg') ? 'ogg' : 'webm';
          const uploaded = await attemptMediaApi.uploadAudio(new File([blob], `speaking-${current.key}.${extension}`, { type }));
          setAnswer(current.key, { kind: 'AUDIO', mediaKey: uploaded.url });
          setFinished(true);
        } catch (error) {
          setFinished(false);
          showError(getApiError(error, ui("The recording could not be uploaded. Please record it again.")));
        } finally {
          setUploading(false);
          chunksRef.current = [];
        }
      };
      recorder.start(1_000);
      setPreparingRecording(false);
      setRecording(true);
      setFinished(false);
      setSecondsLeft(RECORD_SECONDS[partNumber]);
      timerRef.current = window.setInterval(() => {
        setSecondsLeft(value => {
          if (value <= 1) {
            window.clearInterval(timerRef.current);
            window.setTimeout(finishRecording, 0);
            return 0;
          }
          return value - 1;
        });
      }, 1000);
    } catch (error) {
      setPreparingRecording(false);
      streamRef.current?.getTracks().forEach(track => track.stop());
      showError(error?.name === 'NotAllowedError'
        ? ui("Microphone access was denied. Allow it in your browser settings and try again.")
        : getApiError(error, ui("Unable to start audio recording.")));
    }
  };

  const goNextPart = async () => {
    await flush();
    const params = new URLSearchParams(searchParams);
    params.set('attemptId', attemptId);
    params.set('question', '1');
    navigate(`/speaking/test/part${partNumber + 1}?${params.toString()}`);
  };
  const primaryAction = () => {
    if (uploading || recording) { showError(ui("Wait for the current recording to finish uploading.")); return; }
    if (isFull && partNumber < 4) void goNextPart();
    else setShowSubmit(true);
  };
  const confirmSubmit = async () => {
    setShowSubmit(false);
    try {
      const result = await submit();
      if (result) {
        approveNavigation();
        navigate(afterSubmitPath ?? `/speaking/result?attemptId=${attemptId}${isPractice ? '&practice=true' : ''}`);
      }
    } catch { /* Shared provider displays a consistent API error. */ }
  };
  const answeredIds = questions.filter(question => answers[question.key]).map(question => question.key);

  return <div className={styles.page}>
    <main className={styles.content}>
      <header className={styles.heading}>
        <div><strong>{ ui("Speaking · Part") + ' ' }{partNumber}</strong><span>{paper.title}</span></div>
        <SaveIndicator status={saveStatus} />
      </header>
      <InstructionBlock title={ui("Question {{value0}} of {{value1}}", {value0:(currentIndex + 1),value1:(questions.length)})}>
        {TITLES[partNumber]}. Record your response when you are ready.</InstructionBlock>
      {narration.speaking && <p role="status">{ui("Reading the instructions and question…")}</p>}
      {narration.needsGesture && <button type="button" onClick={narration.retry}>{ui("Read question aloud")}</button>}
      <section className={styles.workspace}>
        <div className={styles.promptColumn}>
          <article lang="en" translate="no" data-attempt-question={current.key} className={styles.prompt}>
            <span>{currentIndex + 1}</span>
            <div><RichTextContent value={current.text} />
              {current.prompts?.map((prompt, index) => <RichTextContent key={index} value={`${index + 1}. ${prompt.text}`} />)}
            </div>
          </article>
          {part.imageUrl && <img className={styles.singleImage} src={part.imageUrl} alt={ui("Speaking prompt")} />}
          {part.imageUrls?.length > 0 && <div className={styles.imageGrid}>{part.imageUrls.map((url, index) =>
            <img key={url} src={url} alt={ui("Speaking prompt {{value0}}", {value0:(index + 1)})} />)}</div>}
          <PracticeAnswerReveal questionKey={current.key} />
        </div>
        <div className={styles.recorder}>
          <MockAudioRecorder isRecording={recording} isFinished={finished} timeLeft={secondsLeft}
            maxTime={RECORD_SECONDS[partNumber]} onStartRecord={() => void startRecording()} onStopRecord={finishRecording} disabled={uploading || narration.speaking} />
          {uploading && <p className={styles.uploading} role="status">{ui("Uploading recording…")}</p>}
        </div>
      </section>
    </main>
    <TestFooter scrollToQuestions partLabel={ui("Part {{value0}}", {value0:(partNumber)})} questions={questions.map((question, index) => ({ id: question.key, displayLabel: index + 1 }))}
      answeredIds={answeredIds} currentPageQuestionIds={[current.key]}
      onQuestionClick={key => setCurrentIndex(Math.max(0, questions.findIndex(question => question.key === key)))}
      onPrevClick={() => setCurrentIndex(index => Math.max(0, index - 1))}
      onNextClick={() => setCurrentIndex(index => Math.min(questions.length - 1, index + 1))}
      onSubmitClick={primaryAction} submitLabel={isFull && partNumber < 4 ? ui("Next Part") : (submitLabel ?? ui("Submit"))}
      hasPrev={currentIndex > 0} hasNext={currentIndex < questions.length - 1} />
    <SubmitModal title={submitLabel} confirmLabel={submitLabel} message={submitMessage} isOpen={showSubmit} onBack={() => setShowSubmit(false)} onNext={confirmSubmit} />
  </div>;
}

