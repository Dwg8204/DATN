import { SKILLS } from '../../../constants/skills';
import SkillScoreBar from '../../../components/common/SkillScoreBar';
import SkillIcon from '../../../components/common/SkillIcon';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { practiceAttemptsApi } from '../../test-attempts/services/practiceAttemptsApi';
import styles from './Personalization.module.css';
import ui from './LearningSurfaces.module.css';
const routes = {
  GRAMMAR_VOCAB: 'grammar-vocab',
  READING: 'reading',
  LISTENING: 'listening',
  WRITING: 'writing',
  SPEAKING: 'speaking',
};
export default function AbilityAssessmentCard({ profile, loadError = false, allowReassessment = false }) {
  const { t } = useTranslation(),
    navigate = useNavigate();
  const [error, setError] = useState(false),
    [busy, setBusy] = useState(false);
  const open = async (test) => {
    if (busy) return;
    const route = routes[test.skill];
    if (test.purpose === 'EXAM') {
      navigate(
        '/' +
          route +
          '/introduction?testId=' +
          encodeURIComponent(test.testId) +
          '&mode=full',
      );
      return;
    }
    setBusy(true);
    try {
      const attempt = await practiceAttemptsApi.start({
        testId: test.testId,
        attemptId: crypto.randomUUID(),
        mode: 'full',
      });
      navigate(
        '/' +
          route +
          '/test/part1?attemptId=' +
          attempt.attemptId +
          '&practice=true',
      );
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  const skills = ['SPEAKING', 'LISTENING', 'GRAMMAR_VOCAB', 'READING', 'WRITING'].map(skill => profile?.bySkill?.find(row => row.skill === skill) ?? { skill, status: 'NONE' });
  return (
    <section className={`${styles.card} ${ui.dashboardCard}`}>
      <h2>{t('dashboard.abilityTitle')}</h2>
      {profile?.placement && !profile.placement.complete && <p>{t('personalization.placementReplan.help')}</p>}
      {(error || loadError) && (
        <p role="alert">{t('personalization.loadFailed')}</p>
      )}
      <ul className={ui.assessmentRows}>
        {skills.map(s => {
          const test = profile?.placement?.tests?.find(row => row.skill === s.skill);
          const complete = s.assessmentComplete ?? Boolean(s.band);
          const score = s.scoreOutOf50;
          const name = t('personalization.ability.skills.' + s.skill);
          const result = s.skill === 'GRAMMAR_VOCAB' && !s.band && score != null
            ? new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(score) + '/50'
            : s.band;
          return <li key={s.skill} style={{'--skill-color': SKILLS[s.skill].color}}>
            <SkillIcon component={s.skill} /><strong>{name}</strong>
            <SkillScoreBar score={complete ? score : null} />
            {complete && result && !allowReassessment ? <b>{result}</b> :
              <button disabled={busy || !test} onClick={() => open(test)}
                title={!test ? t('personalization.placement.unavailable') : name}>
                {t('dashboard.assess')}
              </button>}
          </li>;
        })}
      </ul>
    </section>
  );
}
