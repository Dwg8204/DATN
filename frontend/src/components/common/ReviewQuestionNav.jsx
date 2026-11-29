import { useUiTranslation } from '../../i18n/useUiTranslation.jsx';
import styles from './ReviewQuestionNav.module.css';

export default function ReviewQuestionNav({ questions }) {
  const ui = useUiTranslation();
  if (!questions || questions.length < 2) return null;
  return <nav className={styles.questions} aria-label={ui('Questions')}>
    {questions.map((question, index) => <button type="button" key={question.key}
      aria-label={ui('Question {{value0}}', { value0: index + 1 })}
      onClick={() => document.getElementById(`review-question-${question.key}`)?.scrollIntoView({ block: 'start' })}>
      {index + 1}
    </button>)}
  </nav>;
}
