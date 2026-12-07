import { useAttemptPresentation } from '../../../context/AttemptPresentation';
import { useUiTranslation } from "../../../i18n/useUiTranslation.jsx";
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useToast } from '../../../context/ToastContext';
import InstructionBlock from '../../../components/common/InstructionBlock';
import RichTextContent from '../../../components/common/RichTextContent';
import TestFooter from '../../../components/layout/TestFooter';
import SubmitModal from '../../../components/shared/SubmitModal/SubmitModal';
import { AttemptPageState, SaveIndicator } from '../../test-attempts/components/AttemptPageState';
import { useTestAttempt } from '../../test-attempts/context/testAttemptContextStore';
import { countWords } from '../utils/wordCount';
import { wouldExceedAnswerLimit, writingAnswerCharacterLimit } from '../utils/writingAnswerLimits';
import { partsInWritingPaper, resumableQuestionKey, writingPartNumber, writingTaskFromPaper, writingWordGuide } from '../utils/writingAttemptPaper';
import PracticeAnswerReveal from '../../practice/components/PracticeAnswerReveal';
import styles from './WritingPartPage.module.css';

export default function WritingPartPage() {
  const { afterSubmitPath, submitLabel, submitMessage } = useAttemptPresentation();
  const ui = useUiTranslation();
  const { t } = useTranslation();
  const { part = 'part1' } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { showError } = useToast();
  const { attemptId, attempt, paper, answers, loading, loadError, saveStatus, submitting, timeExpired,
    isPractice, setAnswer, setCurrentQuestion, flush, submit, approveNavigation } = useTestAttempt();
  const [showSubmit, setShowSubmit] = useState(false);
  const restoredLocationRef = useRef(null);
  const partNumber = writingPartNumber(part);
  const task = useMemo(() => writingTaskFromPaper(paper, part), [paper, part]);
  const availableParts = useMemo(() => partsInWritingPaper(paper), [paper]);
  const partIndex = availableParts.indexOf(part);
  const isFull = paper?.mode === 'full';
  const footerQuestions = useMemo(() => (task?.questions ?? []).map((question, index) => ({ id: question.key, displayLabel: index + 1 })), [task]);
  const currentPageQuestionIds = useMemo(() => footerQuestions.map(question => question.id), [footerQuestions]);
  useEffect(() => {
    if (!task?.questions?.length || !attempt) return;
    const locationKey = `${attempt.attemptId}:${part}`;
    if (restoredLocationRef.current === locationKey) return;
    restoredLocationRef.current = locationKey;
    const savedKey = attempt.progress?.currentQuestionKey;
    const selectedKey = resumableQuestionKey(task, savedKey);
    if (selectedKey === savedKey) {
      document.getElementById(`writing-${savedKey}`)?.scrollIntoView({ block: 'center' });
    } else {
      setCurrentQuestion(selectedKey);
    }
  }, [attempt, part, setCurrentQuestion, task]);

  if (loading || loadError) return <AttemptPageState loading={loading} error={loadError} backHref="/writing/tests" />;
  if (!task) return <AttemptPageState error={ui("The requested Part is not included in this test.")} backHref="/writing/tests" />;

  const navigateToPart = async nextPart => {
    await flush();
    const params = new URLSearchParams(searchParams);
    params.set('attemptId', attemptId);
    navigate(`/writing/test/${nextPart}?${params.toString()}`);
  };

  const handlePrimaryAction = () => {
    if (isFull && partIndex < availableParts.length - 1) {
      void navigateToPart(availableParts[partIndex + 1]).catch(() => undefined);
      return;
    }
    setShowSubmit(true);
  };

  const confirmSubmit = async () => {
    setShowSubmit(false);
    try {
      const result = await submit();
      if (result) {
        approveNavigation();
        navigate(afterSubmitPath ?? `/writing/result?attemptId=${attemptId}${isPractice ? '&practice=true' : ''}`);
      }
    } catch { /* The provider reports the error and keeps the attempt open. */ }
  };

  const scrollToQuestion = key => {
    setCurrentQuestion(key);
    document.getElementById(`writing-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return <div className={styles.page}>
    <div className={styles.content}>
      <div className={styles.heading}>
        <div><strong>{task.title}</strong><span>{paper.title}</span></div>
        <SaveIndicator status={saveStatus} />
      </div>
      <InstructionBlock title={ui("Part {{value0}}", {value0:(partNumber)})}><RichTextContent lang="en" translate="no" value={task.instruction} /></InstructionBlock>
      <div className={styles.taskList}>
        {task.questions.map((question, index) => {
          const answer = answers[question.key];
          const value = answer?.kind === 'TEXT' ? answer.text : '';
          const characterLimit = paper.items?.find(item => item.key === question.key)?.maxCharacters
            ?? writingAnswerCharacterLimit(part, index);
          const inputProps = {
            id: `writing-${question.key}`,
            value,
            disabled: submitting || timeExpired || !attempt?.canAnswer || saveStatus === 'conflict',
            maxLength: characterLimit,
            onFocus: () => setCurrentQuestion(question.key),
            onBeforeInput: event => {
              const inputEvent = event.nativeEvent;
              if (inputEvent.isComposing || !['insertText', 'insertLineBreak'].includes(inputEvent.inputType)) return;
              const inserted = inputEvent.inputType === 'insertLineBreak' ? '\n' : inputEvent.data ?? '';
              const input = event.currentTarget;
              if (inserted && wouldExceedAnswerLimit(value, input.selectionStart, input.selectionEnd,
                inserted, characterLimit)) {
                event.preventDefault();
                showError(ui("This answer cannot exceed {{value0}} characters. Shorten it before continuing.", {value0:(characterLimit)}));
              }
            },
            onPaste: event => {
              const input = event.currentTarget;
              if (wouldExceedAnswerLimit(value, input.selectionStart, input.selectionEnd,
                event.clipboardData.getData('text'), characterLimit)) {
                event.preventDefault();
                showError(ui("This answer cannot exceed {{value0}} characters. Shorten the text before pasting.", {value0:(characterLimit)}));
              }
            },
            onBlur: () => void flush().catch(() => undefined),
            onChange: event => setAnswer(question.key, event.target.value === '' ? null : { kind: 'TEXT', text: event.target.value }),
            placeholder: task.type === 'short' ? 'Type your answer' : 'Write your response here...',
          };
          return <article className={styles.taskCard} key={question.key}>
            <label htmlFor={inputProps.id}><span className={styles.number}>{index + 1}</span><RichTextContent lang="en" translate="no" value={question.text} /></label>
            {task.type === 'short' ? <input {...inputProps} /> : <textarea {...inputProps} rows={task.type === 'email' && index === 1 ? 10 : 6} />}
            <div className={styles.wordCount}><span>{writingWordGuide(task, index) ? ui("{{value0}} {{value1}} · {{value2}}", {value0:(writingWordGuide(task, index)),value1:(t('writingAi.wordUnit')),value2:(t(`writingAi.${task.wordLimits[index].policy}`))}) : ''}</span><strong>{countWords(value)}{' '}{ ui("words ·") + ' ' }{value.length}/{characterLimit}{ ' ' + ui("characters") }</strong></div>
            <PracticeAnswerReveal questionKey={question.key} />
          </article>;
        })}
      </div>
    </div>
    <TestFooter
      partLabel={ui("Part {{value0}}", {value0:(partNumber)})}
      questions={footerQuestions}
      answeredIds={Object.entries(answers).filter(([, answer]) => answer?.kind === 'TEXT' && answer.text.trim()).map(([key]) => key)}
      currentPageQuestionIds={currentPageQuestionIds}
      onQuestionClick={scrollToQuestion}
      onPrevClick={isFull && partIndex > 0 ? () => void navigateToPart(availableParts[partIndex - 1]).catch(() => undefined) : undefined}
      onSubmitClick={handlePrimaryAction}
      submitLabel={isFull && partIndex < availableParts.length - 1 ? ui("Next Part") : submitting ? ui("Submitting…") : (submitLabel ?? ui("Submit"))}
      submitDisabled={submitting || timeExpired || saveStatus === 'conflict' || saveStatus === 'error'}
      hasPrev={isFull && partIndex > 0}
      hasNext={false}
    />
    <SubmitModal title={submitLabel} confirmLabel={submitLabel} message={submitMessage} isOpen={showSubmit} onBack={() => setShowSubmit(false)} onNext={confirmSubmit} busy={submitting} />
  </div>;
}

