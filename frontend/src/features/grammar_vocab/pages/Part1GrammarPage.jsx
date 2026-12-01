import { useAttemptPresentation } from '../../../context/AttemptPresentation';
import { useUiTranslation } from "../../../i18n/useUiTranslation.jsx";
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import TestFooter from '../../../components/layout/TestFooter';
import SubmitModal from '../../../components/shared/SubmitModal/SubmitModal';
import InstructionBlock from '../../../components/common/InstructionBlock';
import MultipleChoice from '../../../components/common/MultipleChoice';
import RichTextContent from '../../../components/common/RichTextContent';
import PracticeAnswerReveal from '../../practice/components/PracticeAnswerReveal';
import { AttemptPageState, SaveIndicator } from '../../test-attempts/components/AttemptPageState';
import { useTestAttempt } from '../../test-attempts/context/testAttemptContextStore';
import styles from './Part1GrammarPage.module.css';
import useUrlQueryState, { queryParam } from '../../../hooks/useUrlQueryState';

const ITEMS_PER_PAGE = 3;
const PAGE_QUERY_SCHEMA = { currentPage: { ...queryParam.positiveInt(1), param: 'page' } };

export default function Part1GrammarPage() {
  const { afterSubmitPath, submitLabel, submitMessage } = useAttemptPresentation();
  const ui = useUiTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { attemptId, attempt, paper, answers, loading, loadError, saveStatus, submitting, timeExpired, isPractice, setAnswer, flush, submit, approveNavigation } = useTestAttempt();
  const [urlState, setUrlState] = useUrlQueryState(PAGE_QUERY_SCHEMA);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const questions = useMemo(() => paper?.parts?.['1']?.questions ?? [], [paper]);
  const isFullTest = paper?.mode === 'full';
  const totalPages = Math.max(1, Math.ceil(questions.length / ITEMS_PER_PAGE));
  const currentPage = Math.min(urlState.currentPage, totalPages);
  const setCurrentPage = next => setUrlState({
    currentPage: typeof next === 'function' ? next(currentPage) : next,
  });
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const currentQuestions = questions.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  const footerQuestions = useMemo(() => questions.map((question, index) => ({
    id: question.key, displayLabel: index + 1,
  })), [questions]);

  if (loading || loadError) return <AttemptPageState loading={loading} error={loadError} />;
  if (!paper?.parts?.['1']) return <AttemptPageState error={ui("Part 1 is not included in this test.")} />;

  const goToPartTwo = async () => {
    await flush();
    const params = new URLSearchParams(searchParams);
    params.set('attemptId', attemptId);
    params.set('isFull', 'true');
    params.set('page', '1');
    navigate(`/grammar-vocab/test/part2?${params.toString()}`);
  };

  const confirmSubmit = async () => {
    setShowSubmitModal(false);
    try {
      const result = await submit();
      if (result) { approveNavigation(); navigate(afterSubmitPath ?? `/grammar-vocab/result?attemptId=${attemptId}${isPractice ? '&practice=true' : ''}`); }
    } catch { /* The provider displays the error. */ }
  };

  return (
    <div className={styles.page}>
      <div className={styles.contentWrap}>
        <div className={styles.headerBlock}>
          <div><div className={styles.partTitle}>{ui("Part 1")}</div><div className={styles.skillTitle}>{ui("Grammar & Vocabulary")}</div></div>
          <SaveIndicator status={saveStatus} />
        </div>
        <InstructionBlock title={ui("Questions {{value0}}-{{value1}}", {value0:(startIndex + 1),value1:(Math.min(startIndex + ITEMS_PER_PAGE, questions.length))})}>
          <RichTextContent value={paper.parts['1'].instruction || 'Choose the correct letter, A, B or C.'} />
        </InstructionBlock>
        <div className={styles.questionsContainer}>
          {currentQuestions.map((question, localIndex) => {
            const answer = answers[question.key];
            const selectedIndex = question.options.findIndex(option => option.id === answer?.optionId);
            return (
              <div data-attempt-question={question.key} key={question.key} className={styles.questionItem}>
                <div className={styles.questionHeader}>
                  <div className={styles.questionNumberBox}><span className={styles.questionNumber}>{startIndex + localIndex + 1}</span></div>
                  <RichTextContent className={styles.questionText} value={question.text} />
                </div>
                <MultipleChoice
                  name={`grammar-question-${question.key}`}
                  options={question.options.map(option => option.text)}
                  value={selectedIndex < 0 ? undefined : selectedIndex}
                  disabled={submitting || timeExpired || !attempt?.canAnswer || saveStatus === 'conflict'}
                  onChange={index => setAnswer(question.key, { kind: 'CHOICE', optionId: question.options[index].id })}
                />
                <PracticeAnswerReveal questionKey={question.key} options={question.options} />
              </div>
            );
          })}
        </div>
      </div>
      <TestFooter scrollToQuestions
        partLabel={ui("Part 1")}
        questions={footerQuestions}
        answeredIds={Object.keys(answers)}
        currentPageQuestionIds={currentQuestions.map(question => question.key)}
        onQuestionClick={key => setCurrentPage(Math.floor(questions.findIndex(question => question.key === key) / ITEMS_PER_PAGE) + 1)}
        onPrevClick={() => setCurrentPage(page => Math.max(1, page - 1))}
        onNextClick={() => setCurrentPage(page => Math.min(totalPages, page + 1))}
        onSubmitClick={isFullTest ? () => void goToPartTwo().catch(() => undefined) : () => setShowSubmitModal(true)}
        submitLabel={isFullTest ? ui("Next Part") : submitting ? ui("Submitting…") : (submitLabel ?? ui("Submit"))}
        submitDisabled={submitting || timeExpired || saveStatus === 'conflict' || saveStatus === 'error'}
        hasPrev={currentPage > 1}
        hasNext={currentPage < totalPages}
      />
      <SubmitModal title={submitLabel} confirmLabel={submitLabel} message={submitMessage} isOpen={showSubmitModal} onBack={() => setShowSubmitModal(false)} onNext={confirmSubmit} busy={submitting} />
    </div>
  );
}
