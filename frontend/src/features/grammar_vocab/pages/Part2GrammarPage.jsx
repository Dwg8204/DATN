import { useAttemptPresentation } from '../../../context/AttemptPresentation';
import { useUiTranslation } from "../../../i18n/useUiTranslation.jsx";
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import TestFooter from '../../../components/layout/TestFooter';
import SubmitModal from '../../../components/shared/SubmitModal/SubmitModal';
import AnswerSelect from '../../../components/common/AnswerSelect';
import InstructionBlock from '../../../components/common/InstructionBlock';
import RichTextContent from '../../../components/common/RichTextContent';
import PracticeAnswerReveal from '../../practice/components/PracticeAnswerReveal';
import { AttemptPageState, SaveIndicator } from '../../test-attempts/components/AttemptPageState';
import { useTestAttempt } from '../../test-attempts/context/testAttemptContextStore';
import styles from './Part2GrammarPage.module.css';
import useUrlQueryState, { queryParam } from '../../../hooks/useUrlQueryState';

const SETS_PER_PAGE = 2;
const PAGE_QUERY_SCHEMA = { currentPage: { ...queryParam.positiveInt(1), param: 'page' } };

export default function Part2GrammarPage() {
  const { afterSubmitPath, submitLabel, submitMessage } = useAttemptPresentation();
  const ui = useUiTranslation();
  const navigate = useNavigate();
  const { attemptId, attempt, paper, answers, loading, loadError, saveStatus, submitting, timeExpired, isPractice, setAnswer, submit, approveNavigation } = useTestAttempt();
  const [urlState, setUrlState] = useUrlQueryState(PAGE_QUERY_SCHEMA);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const sets = useMemo(() => paper?.parts?.['2']?.sets ?? [], [paper]);
  const totalPages = Math.max(1, Math.ceil(sets.length / SETS_PER_PAGE));
  const currentPage = Math.min(urlState.currentPage, totalPages);
  const setCurrentPage = next => setUrlState({
    currentPage: typeof next === 'function' ? next(currentPage) : next,
  });
  const startIndex = (currentPage - 1) * SETS_PER_PAGE;
  const currentSets = sets.slice(startIndex, startIndex + SETS_PER_PAGE);
  const allQuestions = useMemo(() => sets.flatMap(set => set.targetWords).map((target, index) => ({
    id: target.key, displayLabel: index + 26,
  })), [sets]);

  if (loading || loadError) return <AttemptPageState loading={loading} error={loadError} />;
  if (!paper?.parts?.['2']) return <AttemptPageState error={ui("Part 2 is not included in this test.")} />;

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
          <div><div className={styles.partTitle}>{ui("Part 2")}</div><div className={styles.skillTitle}>{ui("Grammar & Vocabulary")}</div></div>
          <SaveIndicator status={saveStatus} />
        </div>
        {currentSets.map(set => {
          const first = allQuestions.findIndex(question => question.id === set.targetWords[0]?.key) + 26;
          const last = first + set.targetWords.length - 1;
          return (
            <div key={set.setId} className={styles.wordSetBlock}>
              <InstructionBlock title={ui("Questions {{value0}}-{{value1}}", {value0:(first),value1:(last)})}>
                <RichTextContent value={set.instruction} />
              </InstructionBlock>
              <div className={styles.matchingArea}>
                <div className={styles.targetWordsColumn}>
                  {set.targetWords.map(target => (
                    <div data-attempt-question={target.key} key={target.key} className={styles.matchingRow}>
                      <div className={styles.targetWordText}>{target.word} = </div>
                      <div className={styles.dropdownContainer}>
                        <AnswerSelect
                          value={answers[target.key]?.optionId ?? ''}
                          disabled={submitting || timeExpired || !attempt?.canAnswer || saveStatus === 'conflict'}
                          onChange={event => setAnswer(target.key, { kind: 'MATCH', optionId: event.target.value })}
                          placeholder={ui("Question {{value0}}", {value0:(allQuestions.findIndex(question => question.id === target.key) + 26)})}
                          ariaLabel={ui("Answer for {{value0}}", {value0:(target.word)})}
                          options={set.options.map(option => ({ value: option.id, label: `${option.id}. ${option.text}` }))}
                        />
                        <PracticeAnswerReveal questionKey={target.key} options={set.options} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <TestFooter scrollToQuestions
        partLabel={ui("Part 2")}
        questions={allQuestions}
        answeredIds={Object.keys(answers)}
        currentPageQuestionIds={currentSets.flatMap(set => set.targetWords.map(target => target.key))}
        onQuestionClick={key => setCurrentPage(Math.floor(sets.findIndex(set => set.targetWords.some(target => target.key === key)) / SETS_PER_PAGE) + 1)}
        onPrevClick={() => setCurrentPage(page => Math.max(1, page - 1))}
        onNextClick={() => setCurrentPage(page => Math.min(totalPages, page + 1))}
        onSubmitClick={() => setShowSubmitModal(true)}
        submitLabel={submitting ? ui("Submitting…") : (submitLabel ?? ui("Submit"))}
        submitDisabled={submitting || timeExpired || saveStatus === 'conflict' || saveStatus === 'error'}
        hasPrev={currentPage > 1}
        hasNext={currentPage < totalPages}
      />
      <SubmitModal title={submitLabel} confirmLabel={submitLabel} message={submitMessage} isOpen={showSubmitModal} onBack={() => setShowSubmitModal(false)} onNext={confirmSubmit} busy={submitting} />
    </div>
  );
}
