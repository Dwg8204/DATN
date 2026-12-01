import { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import api from '../../../services/api';
import { skillEditorUrl } from './fullTestEditorPaths';
import styles from './TestManagerPage.module.css';

export default function FullTestSkillNavigation() {
  const navigate = useNavigate();
  const { search, pathname } = useLocation();
  const { t } = useTranslation();
  const requested = new URLSearchParams(search).get('fullTest');
  const [setId, setIdForEditor] = useState(requested);
  const [set, setDetails] = useState(null);
  useEffect(() => {
    if (requested) setIdForEditor(requested);
  }, [requested]);
  useEffect(() => {
    if (!setId) return;
    const controller = new AbortController();
    api
      .get('/admin/full-tests/' + setId + '/preview', { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setDetails(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setDetails(null);
      });
    return () => controller.abort();
  }, [setId]);
  if (!set || set.id !== setId) return null;
  return (
    <nav className={styles.components} aria-label={set.title}>
      {set.part_contents.order.map((skill) => {
        const paper = set.part_contents.components.find((c) => c.component === skill);
        if (!paper) return null;
        const path = skillEditorUrl(skill, paper.testId);
        const current = pathname === path || pathname.startsWith(path + '/');
        return (
          <button
            type="button"
            key={skill}
            className={current ? styles.activeComponent : undefined}
            aria-current={current ? 'page' : undefined}
            onClick={() => navigate(skillEditorUrl(skill, paper.testId, setId))}
          >
            {t('fullTestAdmin.' + skill)}
          </button>
        );
      })}
    </nav>
  );
}
