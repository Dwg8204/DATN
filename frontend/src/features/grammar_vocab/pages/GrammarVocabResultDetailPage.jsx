import { useUiTranslation } from "../../../i18n/useUiTranslation.jsx";
import ResultBackButton from '../../../components/common/ResultBackButton.jsx';
import { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import AnswerExplanation from '../../../components/common/AnswerExplanation';
import RichTextContent from '../../../components/common/RichTextContent';
import TestFooter from '../../../components/layout/TestFooter';
import { AttemptPageState } from '../../test-attempts/components/AttemptPageState';
import { useAttemptPartResult, useAttemptResult } from '../../test-attempts/hooks/useAttemptResult';
import AttemptScoreSummary from '../../test-attempts/components/AttemptScoreSummary';
import useUrlQueryState, { queryParam } from '../../../hooks/useUrlQueryState';
import styles from './GrammarVocabResultDetailPage.module.css';

const PART1_ITEMS_PER_PAGE = 3;
const DETAIL_QUERY_SCHEMA = {
  selectedPart: { ...queryParam.positiveInt(1, 4), param: 'part' },
  currentPage: { ...queryParam.positiveInt(1), param: 'page' },
};
const statusName = outcome => outcome === 'CORRECT' ? 'correct' : outcome === 'INCORRECT' ? 'wrong' : 'skipped';

function StatusBadge({ outcome }) {
  const ui = useUiTranslation();
  const status = statusName(outcome);
  const labels = { correct: 'Correct', wrong: 'Incorrect', skipped: 'Skipped' };
  return <span className={`${styles.statusBadge} ${styles[status]}`}>{ui(labels[status])}</span>;
}

function Part1Review({ questions, itemMap, startIndex }) {
  return <div className={styles.part1List}>{questions.map((question, index) => {
    const item = itemMap.get(question.key);
    const selected = item?.selectedAnswer?.optionId;
    return <article data-attempt-question={question.key} className={styles.questionCard} key={question.key}>
      <div className={styles.questionHeading}><span className={styles.questionNumber}>{startIndex + index + 1}</span><RichTextContent value={question.text} /><StatusBadge outcome={item?.outcome?.outcome} /></div>
      <div className={styles.part1Options}>{question.options.map(option => {
        const correct = option.id === item?.correctAnswer;
        const wrongSelection = option.id === selected && !correct;
        return <div className={`${styles.optionRow} ${correct ? styles.correctOption : ''} ${wrongSelection ? styles.wrongOption : ''}`} key={option.id}>
          <span className={styles.optionLetter}>{String.fromCharCode(65 + Number(option.id.slice(1)))}</span><span>{option.text}</span>
        </div>;
      })}</div>
      <AnswerExplanation text={item?.explanation} />
    </article>;
  })}</div>;
}

function Part2Review({ wordSet, itemMap }) {
  const ui = useUiTranslation();
  return <div className={styles.part2Layout}>
    <div className={styles.matchingList}>{wordSet.targetWords.map(target => {
      const item = itemMap.get(target.key);
      const status = statusName(item?.outcome?.outcome);
      const selected = wordSet.options.find(option => option.id === item?.selectedAnswer?.optionId);
      const correct = wordSet.options.find(option => option.id === item?.correctAnswer);
      return <article data-attempt-question={target.key} className={styles.matchingItem} key={target.key}>
        <div className={styles.matchingPrompt}>
          <span className={styles.targetWord}>{target.word}</span>
          <StatusBadge outcome={item?.outcome?.outcome} />
        </div>
        <div className={styles.answerComparison}>
          <div className={styles.answerLine}>
            <span>{ui("Your answer")}</span>
            <div className={`${styles.answerField} ${styles[`${status}Field`]}`}>{selected ? ui("{{value0}}. {{value1}}", {value0:(selected.id),value1:(selected.text)}) : ui("No answer")}</div>
          </div>
          {correct && <div className={styles.answerLine}>
            <span>{ui("Correct answer")}</span><div className={styles.correctField}>{correct.id}. {correct.text}</div>
          </div>}
        </div>
        <AnswerExplanation text={item?.explanation} />
      </article>;
    })}</div>
    <aside className={styles.optionBank}><h2>{ui("Options")}</h2>{wordSet.options.map(option => <div key={option.id}><strong>{option.id}</strong><span>{option.text}</span></div>)}</aside>
  </div>;
}

export default function GrammarVocabResultDetailPage() {
  const ui = useUiTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const attemptId = searchParams.get('attemptId');
  const isPractice = searchParams.get('practice') === 'true';
  const [urlState, setUrlState] = useUrlQueryState(DETAIL_QUERY_SCHEMA);
  const { selectedPart, currentPage } = urlState;
  const setCurrentPage = next => setUrlState(current => ({ currentPage: typeof next === 'function' ? next(current.currentPage) : next }));
  const summary = useAttemptResult(attemptId, 'GRAMMAR_VOCAB');
  const availableParts = useMemo(() => summary.data?.result?.parts?.map(part => part.partNumber) ?? [], [summary.data]);
  const activePart = availableParts.includes(selectedPart) ? selectedPart : availableParts[0] ?? null;
  const detail = useAttemptPartResult(attemptId, activePart, 'GRAMMAR_VOCAB');
  const paper = detail.data?.paper;
  const itemMap = useMemo(() => new Map((detail.data?.items ?? []).map(item => [item.key, item])), [detail.data]);
  const isPart1 = activePart === 1;
  const questions = paper?.questions ?? [];
  const sets = paper?.sets ?? [];
  const totalPages = isPart1 ? Math.max(1, Math.ceil(questions.length / PART1_ITEMS_PER_PAGE)) : Math.max(1, sets.length);
  const startIndex = (currentPage - 1) * PART1_ITEMS_PER_PAGE;
  const visibleQuestions = questions.slice(startIndex, startIndex + PART1_ITEMS_PER_PAGE);
  const visibleSet = sets[currentPage - 1];
  const footerQuestions = isPart1
    ? questions.map((question, index) => ({ id: question.key, displayLabel: index + 1 }))
    : sets.flatMap(set => set.targetWords).map((target, index) => ({ id: target.key, displayLabel: index + 26 }));
  const currentQuestionIds = isPart1 ? visibleQuestions.map(question => question.key) : visibleSet?.targetWords.map(target => target.key) ?? [];
  const answeredIds = (detail.data?.items ?? []).filter(item => item.selectedAnswer).map(item => item.key);

  if (summary.loading || summary.error) return <AttemptPageState loading={summary.loading} error={summary.error}  backHref={isPractice ? '/grammar-vocab/practice' : '/grammar-vocab/tests'} />;
  if (!activePart || detail.loading || detail.error) return <AttemptPageState loading={!detail.error} error={detail.error}  backHref={isPractice ? '/grammar-vocab/practice' : '/grammar-vocab/tests'} />;

  const changePart = part => setUrlState({ selectedPart: part, currentPage: 1 });
  const previous = () => {
    if (currentPage > 1) setCurrentPage(page => page - 1);
    else {
      const index = availableParts.indexOf(activePart);
      if (index > 0) setUrlState({ selectedPart: availableParts[index - 1], currentPage: 1 });
    }
  };
  const next = () => {
    if (currentPage < totalPages) setCurrentPage(page => page + 1);
    else {
      const index = availableParts.indexOf(activePart);
      if (index < availableParts.length - 1) setUrlState({ selectedPart: availableParts[index + 1], currentPage: 1 });
    }
  };

  return <div className={styles.page}>
    <main className={styles.content}>
      <ResultBackButton to={`/grammar-vocab/result?attemptId=${encodeURIComponent(attemptId)}${isPractice ? '&practice=true' : ''}`} />
      <div className={styles.scoreWrap}>
        <AttemptScoreSummary score={summary.data?.score} maxScore={summary.data?.maxScore} title={ui("Final score")} subtitle={ui("Grammar & Vocabulary")} />
      </div>
      {availableParts.length > 1 && <div className={styles.partTabs}>{availableParts.map(part => <button key={part} className={activePart === part ? styles.activeTab : ''} onClick={() => changePart(part)}>{ ui("Part") + ' ' }{part} · {part === 1 ? ui("Grammar") : ui("Vocabulary")}</button>)}</div>}
      <div className={styles.sectionHeader}>
        <strong>{isPart1 ? ui("Questions {{value0}}-{{value1}}", {value0:(startIndex + 1),value1:(Math.min(startIndex + PART1_ITEMS_PER_PAGE, questions.length))}) : ui("Questions {{value0}}-{{value1}}", {value0:(currentPage * 5 + 21),value1:(currentPage * 5 + 25)})}</strong>
        <span>{isPart1 ? ui("Choose the correct letter, A, B or C.") : ui("Review each word and its selected match.")}</span>
      </div>
      {isPart1 ? <Part1Review startIndex={startIndex} questions={visibleQuestions} itemMap={itemMap} /> : <Part2Review wordSet={visibleSet} itemMap={itemMap} />}
    </main>
    <TestFooter scrollToQuestions
      partLabel={ui("Part {{value0}}", {value0:(activePart)})}
      questions={footerQuestions}
      answeredIds={answeredIds}
      currentPageQuestionIds={currentQuestionIds}
      onQuestionClick={key => {
        if (isPart1) setCurrentPage(Math.floor(questions.findIndex(question => question.key === key) / PART1_ITEMS_PER_PAGE) + 1);
        else setCurrentPage(sets.findIndex(set => set.targetWords.some(target => target.key === key)) + 1);
      }}
      onPrevClick={previous}
      onNextClick={next}
      onSubmitClick={() => navigate(isPractice ? '/grammar-vocab/practice' : '/grammar-vocab/tests')}
      submitLabel={ui("Take another test")}
      hasPrev={currentPage > 1 || availableParts.indexOf(activePart) > 0}
      hasNext={currentPage < totalPages || availableParts.indexOf(activePart) < availableParts.length - 1}
    />
  </div>;
}
