import { useAttemptPresentation } from '../../../context/AttemptPresentation';
import { useUiTranslation } from "../../../i18n/useUiTranslation.jsx";
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import TestFooter from '../../../components/layout/TestFooter';
import SubmitModal from '../../../components/shared/SubmitModal/SubmitModal';
import AudioPlayer from '../../../components/shared/AudioPlayer/AudioPlayer';
import AnswerSelect from '../../../components/common/AnswerSelect';
import InstructionBlock from '../../../components/common/InstructionBlock';
import RichTextContent from '../../../components/common/RichTextContent';
import { AttemptPageState, SaveIndicator } from '../../test-attempts/components/AttemptPageState';
import { useTestAttempt } from '../../test-attempts/context/testAttemptContextStore';
import PracticeAnswerReveal from '../../practice/components/PracticeAnswerReveal';
import styles from './Part3ListeningPage.module.css';

export default function Part3ListeningPage() {
  const { afterSubmitPath, submitLabel, submitMessage } = useAttemptPresentation();
  const ui = useUiTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { attemptId, attempt, paper, answers, loading, loadError, saveStatus, submitting, timeExpired, isPractice, setAnswer, flush, submit, approveNavigation } = useTestAttempt();
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const part = paper?.parts?.['3'];
  const isFullTest = paper?.mode === 'full';

  if (loading || loadError) return <AttemptPageState loading={loading} error={loadError} />;
  if (!part) return <AttemptPageState error={ui("Part 3 is not included in this test.")} />;

  const goToPartFour = async () => {
    await flush();
    const params = new URLSearchParams(searchParams);
    params.set('attemptId', attemptId);
    navigate(`/listening/test/part4?${params.toString()}`);
  };

  const confirmSubmit = async () => {
    setShowSubmitModal(false);
    try {
      const result = await submit();
      if (result) { approveNavigation(); navigate(afterSubmitPath ?? `/listening/result?attemptId=${attemptId}${isPractice ? '&practice=true' : ''}`); }
    } catch { /* The provider displays the error. */ }
  };

  const questions = part.statements.map((item, index) => ({ id: item.key, displayLabel: '15' + String.fromCharCode(97 + index) }));

  return (
    <div className={styles.page}>
      <div className={styles.contentWrap}>
        <div className={styles.headerBlock}>
          <div><div className={styles.partTitle}>{ui("Part 3")}</div><div className={styles.skillTitle}>{ui("LISTENING TEST")}</div></div>
          <SaveIndicator status={saveStatus} />
        </div>
        <InstructionBlock title={ui("Question 15", {})}>
          {part.context}
        </InstructionBlock>
        <div className={styles.mainArea}>
          <div className={styles.questionSection}>
            <div className={styles.questionItem}>
              <div className={styles.questionText}>{part.subTitle}</div>
              <div className={styles.matchingList}>
                {part.statements.map(stmt => {
                  const answer = answers[stmt.key];
                  const selectedOption = answer ? part.options.find(opt => opt.id === answer.optionId) : null;
                  return (
                    <div data-attempt-question={stmt.key} key={stmt.key} className={styles.matchItem}>
                      <RichTextContent className={styles.statementText} value={stmt.text}/>
                      <div className={styles.dropdownContainer}>
                        <AnswerSelect
                          value={selectedOption?.text || ''}
                          disabled={submitting || timeExpired || !attempt?.canAnswer || saveStatus === 'conflict'}
                          onChange={(event) => {
                            const opt = part.options.find(o => o.text === event.target.value);
                            if (opt) setAnswer(stmt.key, { kind: 'MATCH', optionId: opt.id });
                          }}
                          placeholder={ui("Select opinion")}
                          ariaLabel={ui("Answer for statement", {})}
                          options={part.options.map((opt, i) => ({ value: opt.text, label: `${String.fromCharCode(65 + i)}. ${opt.text}` }))}
                        />
                        <PracticeAnswerReveal questionKey={stmt.key} options={part.options} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          <div className={styles.audioSection}>
            <AudioPlayer src={part.audioUrl} maxPlays={2} allowSkip={!isFullTest} />
          </div>
        </div>
      </div>
      <TestFooter scrollToQuestions
        partLabel={ui("Part 3")}
        questions={questions}
        answeredIds={questions.filter(item => answers[item.id]).map(item => item.id)}
        currentPageQuestionIds={questions.map(item => item.id)}
        onPrevClick={() => { const params = new URLSearchParams(searchParams); params.set('attemptId', attemptId); navigate(`/listening/test/part2?${params}`); }}
        onNextClick={() => {}}
        onSubmitClick={isFullTest ? () => void goToPartFour().catch(() => undefined) : () => setShowSubmitModal(true)}
        submitLabel={isFullTest ? ui("Next Part") : submitting ? ui("Submitting…") : (submitLabel ?? ui("Submit"))}
        submitDisabled={submitting || timeExpired || saveStatus === 'conflict' || saveStatus === 'error'}
        hasPrev={isFullTest}
        hasNext={false}
      />
      <SubmitModal title={submitLabel} confirmLabel={submitLabel} message={submitMessage} isOpen={showSubmitModal} onBack={() => setShowSubmitModal(false)} onNext={confirmSubmit} busy={submitting} />
    </div>
  );
}
