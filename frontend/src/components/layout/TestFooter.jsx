import {useSectionSubmit} from '../../features/full-test/useSectionSubmit';
import { useUiTranslation } from "../../i18n/useUiTranslation.jsx";
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import styles from './TestFooter.module.css';

function findQuestion(key) {
  return document.querySelector('[data-attempt-question="' + CSS.escape(key) + '"]');
}

export default function TestFooter({
  partLabel = 'Part 1',
  questions = [],
  answeredIds = [],
  currentPageQuestionIds = [],
  onQuestionClick,
  scrollToQuestions = false,
  onPrevClick,
  onNextClick,
  onSubmitClick,
  submitLabel = 'Submit',
  hasPrev = true,
  hasNext = true,
  hideNext: _hideNext = false, // backward compatibility with Part4
  submitDisabled = false,
}) {
  const ui = useUiTranslation();
  const sectionSubmit=useSectionSubmit();
  const questionListRef = useRef(null);
  const questionNodeRefs = useRef(new Map());
  const [selectedKey, setSelectedKey] = useState(null);
  const pendingScroll = useRef(null);
  const selectedOnPage = currentPageQuestionIds.some(id => String(id) === selectedKey);
  const activeKey = selectedOnPage ? selectedKey : String(currentPageQuestionIds[0]);

  // A page change can commit after the click. Scroll only once the selected row is mounted.
  useLayoutEffect(() => {
    if (pendingScroll.current === null) return;
    const target = findQuestion(pendingScroll.current);
    if (target) {
      target.scrollIntoView({ block: 'center', behavior: 'instant' });
      pendingScroll.current = null;
    }
  });

  function selectQuestion(id) {
    if (scrollToQuestions) {
      const key = String(id);
      setSelectedKey(key);
      const target = findQuestion(key);
      pendingScroll.current = target ? null : key;
      target?.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
    onQuestionClick?.(id);
  }

  const validQuestions = questions.filter(
    (question) => (
      question?.id !== undefined
      && question?.id !== null
      && String(question.id).trim() !== ''
    ),
  );

  useEffect(() => {
    const list = questionListRef.current;
    const activeNode = questionNodeRefs.current.get(activeKey);
    if (!list || !activeNode) return;

    const targetLeft = activeNode.offsetLeft - ((list.clientWidth - activeNode.offsetWidth) / 2);
    list.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
  }, [activeKey]);

  return (
    <div className={styles.testFooter}>
      <div className={styles.leftSection}>
        <div className={styles.partLabel}>{partLabel}</div>
        <div className={styles.questionList} ref={questionListRef}>
          {validQuestions.map((q) => {
            const isAnswered = answeredIds.includes(String(q.id));
            const isOnCurrentPage = currentPageQuestionIds.some((id) => String(id) === String(q.id));
            return (
              <button type="button"
                key={q.id}
                ref={(node) => {
                  if (node) questionNodeRefs.current.set(String(q.id), node);
                  else questionNodeRefs.current.delete(String(q.id));
                }}
                className={`
                  ${styles.questionNode}
                  ${isAnswered ? styles.nodeAnswered : (isOnCurrentPage ? styles.nodeCurrentPage : '')}
                  ${isOnCurrentPage ? styles.nodeCurrentOutline : ''}
                `}
                aria-current={scrollToQuestions && selectedOnPage && selectedKey === String(q.id) ? 'step' : undefined}
                onClick={() => selectQuestion(q.id)}
              >
                <span className={styles.questionNodeText}>{q.displayLabel || q.id}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className={styles.rightSection}>
        <div className={styles.navArrows}>
          <button
            className={`${styles.arrowBtn} ${styles.arrowBtnPrev} ${!hasPrev ? styles.arrowBtnDisabled : ''}`}
            onClick={hasPrev ? onPrevClick : undefined}
          >
            <div className={styles.arrowIconWrap}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M15 18L9 12L15 6" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>
          </button>
          <button
            className={`${styles.arrowBtn} ${styles.arrowBtnNext} ${!hasNext ? styles.arrowBtnDisabled : ''}`}
            onClick={hasNext ? onNextClick : undefined}
          >
            <div className={styles.arrowIconWrap}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M9 18L15 12L9 6" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>
          </button>
        </div>
        <button className={styles.submitBtn} onClick={onSubmitClick} disabled={submitDisabled}>
          <span className={styles.submitBtnText}>{sectionSubmit && ui(submitLabel)===ui("Submit") ? sectionSubmit.title : ui(submitLabel)}</span>
        </button>
      </div>
    </div>
  );
}
