import { useUiTranslation } from "../../../../../i18n/useUiTranslation.jsx";
import { useContext } from 'react';
import AnswerSelect from '../../../../../components/common/AnswerSelect';
import { ReadingTestContext } from '../../../context/ReadingTestContext';
import styles from './Part4MatchHeading.module.css';
import RichTextContent from '../../../../../components/common/RichTextContent';

const Part4MatchHeading = ({ data }) => {
  const ui = useUiTranslation();
  const { answers, handleAnswerChange, renderAnswerReveal } = useContext(ReadingTestContext);
  if (!data) return null;

  const headingOptions = data.headings.map((heading) => ({ value: heading.id, label: heading.text }));

  return (
    <div className={styles.part}>
      <div className={styles.content}>
          <h2 className={styles.title}>{data.title || "Mission to Mars"}</h2>
          <div className={styles.paragraphList}>
            {data.paragraphs.map((paragraph, index) => (
              <article key={paragraph.id} id={`question-${index + 23}`} data-attempt-question={paragraph.key} className={styles.paragraphRow}>
                <span className={styles.paragraphNumber}>{index + 1}.</span>
                <div className={styles.answerField}>
                  <AnswerSelect
                    className={styles.answerSelect}
                    value={answers[paragraph.id] || ''}
                    onChange={(event) => handleAnswerChange(paragraph.id, event.target.value)}
                    options={headingOptions}
                    placeholder={ui("Question {{value0}}", {value0:(index + 23)})}
                    ariaLabel={ui("Heading for paragraph {{value0}}", {value0:(index + 1)})}
                  />
                  {renderAnswerReveal?.(paragraph.id)}
                </div>
                <RichTextContent className={styles.paragraphText} value={paragraph.content}/>
              </article>
            ))}
          </div>
      </div>
    </div>
  );
};

export default Part4MatchHeading;
