import SkillResources from '../../../components/common/SkillResources';
import { useUiTranslation } from "../../../i18n/useUiTranslation.jsx";
import { useNavigate } from 'react-router-dom';
import styles from './SpeakingFeedPage.module.css';

export default function SpeakingFeedPage() {
  const ui = useUiTranslation();
  const navigate = useNavigate();

  const bandScores = [
    {
      band: 'Level C',
      level: 'Expert user',
      desc: 'Speaks fluently and naturally, with almost no hesitation in finding words. Ideas are expanded logically and profoundly, especially in Part 4. Uses a rich vocabulary, including idioms and fixed phrases (collocations). Able to express abstract topics easily.'
    },
    {
      band: 'Level B2',
      level: 'Good user',
      desc: 'Able to speak continuously within the allotted time. Occasionally hesitates when handling difficult topics, but does not interrupt the flow of the conversation for too long. Uses complex sentences and different tenses well. Grammatical errors are few and do not affect the content.'
    },
    {
      band: 'Level B1',
      level: 'Independent user',
      desc: 'Speaks at length without noticeable effort or loss of coherence. May demonstrate language-related hesitation at times, or some repetition and/or self-correction. Uses a range of connectives and discourse markers with some flexibility.'
    },
    {
      band: 'Level A2',
      level: 'Basic user',
      desc: 'Usually maintains the flow of speech but uses repetition, self-correction, and/or slow speech to keep going. Cannot respond without noticeable pauses and may speak slowly. Links basic sentences but with some breakdowns in coherence. Able to talk about familiar topics.'
    },
    {
      band: 'Level A1',
      level: 'Beginner user',
      desc: 'Pauses lengthily before most words with little communication possible. Produces only isolated words or memorized utterances. In some cases, no communication is possible and no rateable language is present.'
    }
  ];

  return (
    <div className={styles.page}>
      <div className={styles.section}>
        <div className={styles.titleContainer}>
          <div className={styles.title}>
            <span className={styles.titleLight}>{ui("Speaking")}</span>{ ' ' + ui("Feed") }</div>
          <div className={styles.divider}></div>
        </div>
        <div className={styles.contentBlock}>
          <div className={styles.heading}>
            <span className={styles.headingBold}>{ ui("Speaking") + ' ' }</span>
            <span className={styles.headingLight}>{ui("band scores")}</span>
          </div>
          <div className={styles.textBlock}>
            <p>{ui("The Aptis Speaking test is assessed by experienced language experts to ensure objectivity and accuracy. Examiners evaluate your recorded responses against standardized assessment criteria, and their performance is subject to regular quality monitoring and review.")}</p>
            <p>{ui("The Speaking test consists of four parts that increase in difficulty, assessing language proficiency from beginner to advanced levels (A1 – C2 on the CEFR scale). Candidates complete the test on a computer, and the total duration is approximately 12 minutes.")}</p>
            <p>{ui("Your responses in the Speaking component are assessed against the following criteria:")}</p>
            <p>{ui("Grammatical Range and Accuracy: The ability to use a variety of grammatical structures and appropriate vocabulary accurately.")}</p>
            <p>{ui("Pronunciation: The clarity of speech, including individual sounds, word stress, and natural intonation.")}</p>
            <p>{ui("Fluency: The speed and smoothness of speech, and the ability to link ideas together without excessive hesitation.")}</p>
            <p>{ui("Task Fulfillment: The ability to address the prompt effectively, providing relevant answers and developing ideas within the given time limits.")}</p>
            <p>{ui("Each part of the Speaking test focuses on specific skills, ranging from providing basic personal information to comparing and discussing abstract topics. To find out more about the detailed scoring levels, you can refer to the official AptiMate public band descriptors.")}</p>
          </div>

          <div className={styles.bandScoresGrid}>
            {bandScores.map((score, index) => (
              <div key={index} className={styles.scoreCard}>
                <h3 className={styles.scoreBand}>{ui(score.band)}</h3>
                <div className={styles.scoreDetail}>
                  <div className={styles.scoreRow}>
                    <span className={styles.scoreLabel}>{ui("Skill level")}</span>
                    <span className={styles.scoreValue}>{ui(score.level)}</span>
                  </div>
                  <div className={styles.scoreRow}>
                    <span className={styles.scoreLabel}>{ui("Description")}</span>
                    <span className={styles.scoreValue}>{ui(score.desc)}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <SkillResources skill="speaking" />

      <button className={styles.goToTestBtn} onClick={() => navigate('/speaking/tests')}>{ui("View Test List")}</button>
    </div>
  );
}
