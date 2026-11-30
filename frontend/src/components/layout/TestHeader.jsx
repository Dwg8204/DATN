import { useUiTranslation } from "../../i18n/useUiTranslation.jsx";
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import styles from './TestHeader.module.css';
import { getReadingRemainingSeconds } from '../../features/module-reading/utils/readingSessionStorage';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../context/ThemeContext';

const LOGO_LIGHT = 'https://res.cloudinary.com/dkrisyrlh/image/upload/v1783651299/logo_t%C3%A1ch_n%E1%BB%81n_wisae6.png';
const LOGO_DARK = 'https://res.cloudinary.com/dkrisyrlh/image/upload/v1790742935/aptimate/branding/logo_white_text_transparent_v2.png';

function formatRemainingTime(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
  const seconds = (totalSeconds % 60).toString().padStart(2, '0');
  return `${minutes}:${seconds}`;
}

export default function TestHeader({ testTakerId = 'Test taker ID', timeRemaining, controlledTimer = false,
  onConfirmExit, exitMessage, exitLabel, showTimer = true, showExit = true, confirmExit = showExit, finalizingExpired = false, exitMode = 'exam' }) {
  const ui = useUiTranslation();
  const { theme } = useTheme();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const location = useLocation();
  const params = exitMessage ? new URLSearchParams(location.search) : null;
  const section = Number(params?.get('section') || 1);
  const sequence = exitMessage && params.get('sequence')?.split(',');
  const completed = new Set(params?.get('completed')?.split(','));
  const [showExitModal, setShowExitModal] = useState(false);
  const [exiting, setExiting] = useState(false);
  const isReadingTest = location.pathname.startsWith('/reading/test/');
  const [remainingSeconds, setRemainingSeconds] = useState(() => {
    if (isReadingTest) return getReadingRemainingSeconds();
    return null;
  });

  useEffect(() => {
    if (controlledTimer) return undefined;
    if (!isReadingTest) return undefined;

    const updateTimer = () => {
      let remaining = null;
      if (isReadingTest) {
        remaining = getReadingRemainingSeconds();
      }
      setRemainingSeconds(remaining);

    };

    updateTimer();
    const intervalId = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(intervalId);
  }, [controlledTimer, isReadingTest]);

  const displayedTime = controlledTimer
    ? (timeRemaining ?? '--:--')
    : (timeRemaining || (remainingSeconds === null ? '' : formatRemainingTime(remainingSeconds)));

  const handleExitClick = () => {
    if (!confirmExit) {
      navigate('/');
      return;
    }
    setShowExitModal(true);
  };

  const handleCloseModal = () => {
    setShowExitModal(false);
  };

  const handleConfirmExit = async () => {
    if (exiting) return;
    setExiting(true);
    try {
      const destination = onConfirmExit ? await onConfirmExit() : '/';
      if (destination !== false) navigate(typeof destination === 'string' ? destination : '/');
    } catch {
      // The attempt flow displays the API error and keeps the learner in the test.
    } finally {
      setExiting(false);
    }
  };

  return (
    <header className={styles.testHeader}>
      <div className={styles.inner}>
        <div className={styles.leftSide}>
          <button className={styles.logoBtn} onClick={handleExitClick} title={t('test.exit')} disabled={finalizingExpired}>
            <img
              src={theme === 'dark' ? LOGO_DARK : LOGO_LIGHT}
              alt={ui("AptiMate Logo")}
              className={styles.logo}
            />
          </button>
          <div className={styles.testTakerInfo}>
            <span className={styles.testTakerLabel}>{ui(testTakerId)}{exitMessage && ' · '+section+'/5'}</span>
            {sequence && <ol className={styles.sectionSteps}>
              {sequence.map((skill, index) => <li key={skill} aria-current={index + 1 === section ? 'step' : undefined}
                title={t('fullTestAdmin.' + skill)} aria-label={t('fullTestAdmin.' + skill)}>
                {completed.has(skill) ? '✓' : index + 1}
              </li>)}
            </ol>}
            {exitMessage && showTimer && <span className={styles.srOnly} role="status">
              {['05:00', '01:00', '00:00'].includes(displayedTime) ? t('test.timeRemaining') + ' ' + displayedTime : ''}
            </span>}
          </div>
        </div>

        <div className={styles.rightSide}>
          {showTimer && <div className={styles.timeWrap}>
            <div className={styles.timeLabel}>{finalizingExpired ? t('test.finalizing') : t('test.timeRemaining')}</div>
            <div className={styles.timeRow}>
              <div className={styles.timeIconWrap}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M12 22C17.5228 22 22 17.5228 22 12C22 6.47715 17.5228 2 12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 22 12 22Z" stroke="var(--text-primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M12 6V12L16 14" stroke="var(--text-primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <div className={styles.timeValue}>{displayedTime}</div>
            </div>
          </div>}
          {showExit && <button className={styles.exitBtn} onClick={handleExitClick} disabled={finalizingExpired}>
            <span className={styles.exitBtnText}>{t('test.exit')}</span>
          </button>}
        </div>
      </div>

      {confirmExit && showExitModal && (
        <div className={styles.modalOverlay}>
          <div className={styles.exitModal}>
            <div className={styles.closeIcon} onClick={handleCloseModal}>
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12" width="16" height="16">
                <path d="M0.750453 11.2348L5.99309 5.99219M11.2357 0.749547L5.99309 5.99219M5.99309 5.99219L0.750453 0.749547M5.99309 5.99219L11.2357 11.2348" stroke="var(--text-primary)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <p className={styles.modalText}>
              {t('test.exitQuestion')}<br /><br />
              {exitMessage ?? (exitMode === 'practice'
                ? t('practice.exitMessage')
                : controlledTimer ? t('test.examExitMessage') : ui("Your progress will not be saved if you leave now."))}<br />
              {t('test.stillExit')}
            </p>
            <div className={styles.modalActions}>
              <button className={styles.stayBtn} onClick={handleCloseModal} disabled={exiting}>{exitMode === 'practice' ? t('practice.stay') : t('test.stay')}</button>
              <button className={styles.confirmExitBtn} onClick={handleConfirmExit} disabled={exiting || finalizingExpired}>{exiting ? t('test.leaving') : exitLabel ?? (exitMode === 'practice' ? t('practice.leave') : t('test.submitAndExit'))}</button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
