import SkillScoreBar from '../../../components/common/SkillScoreBar';
import { SKILLS } from '../../../constants/skills';
import {commentPollDelay} from '../../personalization/services/commentPolling';
import { personalizationApi } from '../../personalization/services/personalizationApi';
import AbilityAssessmentCard from '../../personalization/components/AbilityAssessmentCard';
import { useUiTranslation } from "../../../i18n/useUiTranslation.jsx";
import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import OnboardingDialog from '../../personalization/components/OnboardingDialog';
import SkillIcon from '../../../components/common/SkillIcon';
import { ArrowUpRight } from 'lucide-react';
import { practiceAttemptsApi } from '../../test-attempts/services/practiceAttemptsApi';
import { testAttemptsApi } from '../../test-attempts/services/testAttemptsApi';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { TotalTestsIcon, AvgScoreIcon, AvgBandIcon, StreakIcon, BestSkillIcon, WeakSkillIcon } from '../components/DashboardIcons';
import styles from './DashboardPage.module.css';
import CycleProgress from '../../personalization/components/CycleProgress';
import GoalProgressCard from '../../personalization/components/GoalProgressCard';
import StudyPlanCard from '../../personalization/components/StudyPlanCard';
import PersonalCommentCard from '../../personalization/components/PersonalCommentCard';
import WeeklyReportsCard from '../../personalization/components/WeeklyReportsCard';
import useUrlQueryState, { queryParam } from '../../../hooks/useUrlQueryState';
import { useTranslation } from 'react-i18next';

const DASHBOARD_QUERY_SCHEMA = {
  skillFilter: { ...queryParam.enum(['all', 'listening', 'reading', 'writing', 'speaking', 'grammar','fullTest'], 'all'), param: 'skill' },
  partFilter: { ...queryParam.enum(['all', 'full', 'part1', 'part2', 'part3', 'part4'], 'all'), param: 'part' },
  dateFilter: { ...queryParam.enum(['all', '7', '30', '90'], 'all'), param: 'range' },
};

const SKILL_COLORS = Object.fromEntries(Object.values(SKILLS).filter(skill=>skill.minutes).map(skill=>[skill.key,skill.color]));

function activityDate(item) {
  return item.submittedAt ?? item.endedAt ?? item.startedAt;
}

export default function DashboardPage() {
  const ui = useUiTranslation();
  const { t, i18n } = useTranslation();
  const overviewRequest = useRef(null);
  const [reloadOverview, setReloadOverview] = useState(0);
  const [overview, setOverview] = useState(null);
  const location = useLocation();
  const navigate = useNavigate();
  const [onboardingStep,setOnboardingStep] = useState(null);
  useEffect(()=>{
    if(!location.state?.goalJustCreated || !overview?.profile?.placement)return;
    if(!overview.profile.placement.complete)setOnboardingStep('placement');
    const { goalJustCreated, ...rest } = location.state;
    navigate(location.pathname+location.search,{replace:true,state:rest});
  },[location, navigate, overview]);
  const [personalizationError, setPersonalizationError] = useState(false);
  useEffect(() => {
    let active = true,
      timer, pollAttempt = 0, failures = 0;
    const load = async () => {
      try {
        let value = await (overviewRequest.current ??=
          personalizationApi.overview());
        overviewRequest.current = null;
        if (!active) return;
        // Render the read result immediately; background sync must not block these cards.
        setOverview(value);
        setPersonalizationError(false);
        if (value.needsSync) {
          await personalizationApi.sync();
          if (!active) return;
          value = await personalizationApi.overview(true);
        }
        if (!active) return;
        setOverview(value);
        setPersonalizationError(false);
        failures = 0;
        const delay=commentPollDelay(value.comment?.status,pollAttempt++);
        if(delay!==null)timer=setTimeout(load,delay);
      } catch {
        overviewRequest.current = null;
        if (active) {
          setPersonalizationError(true);
          if (failures++ < 3) timer = setTimeout(load, Math.min(30000, 5000 * 2 ** (failures - 1)));
        }
      }
    };
    void load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [reloadOverview]);
  const [dashboard, setDashboard] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [urlState, setUrlState] = useUrlQueryState(DASHBOARD_QUERY_SCHEMA);
  const { skillFilter, partFilter, dateFilter } = urlState;
  const setSkillFilter = value => setUrlState({ skillFilter: value, partFilter: 'all' });
  const setPartFilter = value => setUrlState({ partFilter: value });
  const setDateFilter = value => setUrlState({ dateFilter: value });

  useEffect(() => {
    const controller = new AbortController();
    testAttemptsApi.dashboard({ skill: skillFilter, part: partFilter, range: dateFilter, signal: controller.signal })
      .then(result => { setDashboard(result); setLoadError(''); })
      .catch(error => { if (error.code !== 'ERR_CANCELED') { setDashboard(null); setLoadError(t('dashboard.loadError')); } });
    return () => controller.abort();
  }, [skillFilter, partFilter, dateFilter, t]);

  const [recent, setRecent] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    const query = { page: 1, pageSize: 3, sort: 'desc', signal: controller.signal };
    Promise.all([testAttemptsApi.history(query), practiceAttemptsApi.history(query)])
      .then(results => {
        if (controller.signal.aborted) return;
        const latest = results.flatMap(result => result.data ?? [])
          .sort((a, b) => Date.parse(activityDate(b)) - Date.parse(activityDate(a)));
        setRecent(latest.slice(0, 3));
      })
      .catch(() => { if (!controller.signal.aborted) setRecent(undefined); });
    return () => controller.abort();
  }, []);
  const totalTests = dashboard?.totalTests ?? 0;
  const streak = dashboard?.streak ?? 0;
  const avgBand = dashboard?.averageBand ?? 'N/A';
  const bestSkill = dashboard?.bestSkill?.name ? dashboard.bestSkill : { name: 'N/A', band: '' };
  const weakSkill = dashboard?.weakSkill?.name ? dashboard.weakSkill : { name: 'N/A', band: '' };
  const avgCriteriaScore = dashboard?.averageScore ?? null;
  const scoreOverTimeData = dashboard?.scoreOverTime ?? [];
  const skillDistData = dashboard?.skillDistribution ?? [];
  const skillCounts = dashboard?.skillCounts ?? { all: 0, listening: 0, reading: 0, writing: 0, speaking: 0, grammar: 0 };
  const partCounts = dashboard?.partCounts ?? {};

  return (
    <div className={styles.page}>
      {onboardingStep && <OnboardingDialog step={onboardingStep} setStep={setOnboardingStep} profile={overview?.profile} close={()=>setOnboardingStep(null)}/>}
      <div className={styles.container}>

        <div className={styles.content}>
          <div className={styles.headerBanner}>
            <div className={styles.titleArea}>
              <div className={styles.titleRow}>
                <h1 className={styles.title}>{t('dashboard.title')}</h1>
                <span className={styles.badge}>{t('dashboard.exam')}</span>
              </div>
              <p className={styles.subtitle}>{t('dashboard.subtitle')}</p>
              {loadError && <p role="alert">{ui.error(loadError)}</p>}
            </div>
            <div className={styles.headerActions}>
            </div>
          </div>

          {personalizationError && <p role="status">{t('personalization.refreshFailed')} <button type="button" onClick={() => setReloadOverview(value => value + 1)}>{t('personalization.retryLoad')}</button></p>}
          <h2 className={styles.sectionTitle}>{t('dashboard.learningPath')}</h2>
          <div className={styles.learningGrid} data-cycle={Boolean(overview?.cycle)}>
            <StudyPlanCard data={overview ? {plan:overview.plan,today:overview.today} : null} loadError={personalizationError && !overview} />
            {overview?.cycle && <CycleProgress cycle={overview.cycle} />}
            <GoalProgressCard data={overview ? {goal:overview.goal,snapshot:overview.progress,cycle:overview.cycle} : null} error={personalizationError && !overview} />
            <AbilityAssessmentCard profile={overview?.profile} loadError={personalizationError && !overview} />
            <PersonalCommentCard result={overview?.comment} />
            <WeeklyReportsCard reports={overview?.recentReports} />
          </div>
          <h2 className={styles.sectionTitle}>{t('dashboard.statistics')}</h2>
          <div className={styles.kpiGrid}>
            <div className={styles.kpiCard} style={{ background: '#f0f9ff', color: '#0284c7', border: '1px solid #e0f2fe', boxShadow: '0 4px 12px rgba(2, 132, 199, 0.15)' }}>
              <div className={styles.kpiIcon} style={{ background: 'rgba(2, 132, 199, 0.15)' }}>
                <TotalTestsIcon size={24} />
              </div>
              <div className={styles.kpiInfo}>
                <div className={styles.kpiLabel} style={{ color: '#0284c7', opacity: 0.85 }}>{t('dashboard.totalTests')}</div>
                <div className={styles.kpiValueRow}>
                  <span className={styles.kpiValue}>{totalTests}</span>
                </div>
                <div className={styles.kpiDesc} style={{ color: '#0284c7', opacity: 0.7 }}>{t('dashboard.totalTestsDesc')}</div>
              </div>
            </div>

            <div className={styles.kpiCard} style={{ background: '#fffbeb', color: '#d97706', border: '1px solid #fef3c7', boxShadow: '0 4px 12px rgba(217, 119, 6, 0.15)' }}>
              <div className={styles.kpiIcon} style={{ background: 'rgba(217, 119, 6, 0.15)' }}>
                <AvgScoreIcon size={24} />
              </div>
              <div className={styles.kpiInfo}>
                <div className={styles.kpiLabel} style={{ color: '#d97706', opacity: 0.85 }}>{t('dashboard.averageScore')}</div>
                <div className={styles.kpiValueRow}>
                  <span className={styles.kpiValue}>{avgCriteriaScore == null ? ui("N/A") : ui("{{value0}}%", {value0:(avgCriteriaScore)})}</span>
                </div>
                <div className={styles.kpiProgressBar}>
                  <div className={styles.kpiProgressFill} style={{ width: `${avgCriteriaScore ?? 0}%`, background: '#f59e0b' }}></div>
                </div>
              </div>
            </div>

            <div className={styles.kpiCard} style={{ background: '#ecfdf5', color: '#059669', border: '1px solid #d1fae5', boxShadow: '0 4px 12px rgba(5, 150, 105, 0.15)' }}>
              <div className={styles.kpiIcon} style={{ background: 'rgba(5, 150, 105, 0.15)' }}>
                <AvgBandIcon size={24} />
              </div>
              <div className={styles.kpiInfo}>
                <div className={styles.kpiLabel} style={{ color: '#059669', opacity: 0.85 }}>{t('dashboard.averageBand')}</div>
                <div className={styles.kpiValueRow}>
                  <span className={styles.kpiValue}>{avgBand}</span>
                </div>
                <div className={styles.kpiDesc} style={{ color: '#059669', opacity: 0.7 }}>{t('dashboard.averageBandDesc')}</div>
              </div>
            </div>

            <div className={styles.kpiCard} style={{ background: '#fff1f2', color: '#e11d48', border: '1px solid #ffe4e6', boxShadow: '0 4px 12px rgba(225, 29, 72, 0.15)' }}>
              <div className={styles.kpiIcon} style={{ background: 'rgba(225, 29, 72, 0.15)' }}>
                <StreakIcon size={24} />
              </div>
              <div className={styles.kpiInfo}>
                <div className={styles.kpiLabel} style={{ color: '#e11d48', opacity: 0.85 }}>{t('dashboard.streak')}</div>
                <div className={styles.kpiValueRow}>
                  <span className={styles.kpiValue}>{t('dashboard.days', { count: streak })}</span>
                </div>
                <div className={styles.kpiDesc} style={{ color: '#e11d48', opacity: 0.7 }}>{t('dashboard.streakDesc')}</div>
              </div>
            </div>

            <div className={styles.kpiCard} style={{ background: '#faf5ff', color: '#7e22ce', border: '1px solid #f3e8ff', boxShadow: '0 4px 12px rgba(126, 34, 206, 0.15)' }}>
              <div className={styles.kpiIcon} style={{ background: 'rgba(126, 34, 206, 0.15)' }}>
                <BestSkillIcon size={24} />
              </div>
              <div className={styles.kpiInfo}>
                <div className={styles.kpiLabel} style={{ color: '#7e22ce', opacity: 0.85 }}>{t('dashboard.bestSkill')}</div>
                <div className={styles.kpiValueRow}>
                  <span className={styles.kpiValue}>{bestSkill.name === 'N/A' ? t('dashboard.noData') : t(`nav.${bestSkill.name.toLowerCase()}`, { defaultValue: bestSkill.name })}</span>
                  {bestSkill.band && <span style={{ fontSize: '14px', fontWeight: '800', color: '#6b21a8', background: 'rgba(126, 34, 206, 0.15)', padding: '2px 8px', borderRadius: '6px' }}>{t('dashboard.band', { band: bestSkill.band })}</span>}
                </div>
              </div>
            </div>

            <div className={styles.kpiCard} style={{ background: '#fff7ed', color: '#ea580c', border: '1px solid #ffedd5', boxShadow: '0 4px 12px rgba(234, 88, 12, 0.15)' }}>
              <div className={styles.kpiIcon} style={{ background: 'rgba(234, 88, 12, 0.15)' }}>
                <WeakSkillIcon size={24} />
              </div>
              <div className={styles.kpiInfo}>
                <div className={styles.kpiLabel} style={{ color: '#ea580c', opacity: 0.85 }}>{t('dashboard.weakSkill')}</div>
                <div className={styles.kpiValueRow}>
                  <span className={styles.kpiValue}>{weakSkill.name === 'N/A' ? t('dashboard.noData') : t(`nav.${weakSkill.name.toLowerCase()}`, { defaultValue: weakSkill.name })}</span>
                  {weakSkill.band && <span style={{ fontSize: '14px', fontWeight: '800', color: '#9a3412', background: 'rgba(234, 88, 12, 0.15)', padding: '2px 8px', borderRadius: '6px' }}>{t('dashboard.band', { band: weakSkill.band })}</span>}
                </div>
              </div>
            </div>
          </div>

          <div className={styles.filterBar}>
            <div className={styles.filterRow}>
              <span className={styles.filterLabel}>{t('dashboard.skill')}:</span>
              <div className={styles.filterBtnGroup}>
                <button
                  className={`${styles.filterBtn} ${skillFilter === 'all' ? styles.active : ''}`}
                  onClick={() => setSkillFilter('all')}
                >
                  {t('dashboard.all')}
                </button>
                <button
                  className={`${styles.filterBtn} ${skillFilter === 'listening' ? styles.active : ''}`}
                  onClick={() => setSkillFilter('listening')}
                >
                  {t('nav.listening')} ({skillCounts.listening})
                </button>
                <button
                  className={`${styles.filterBtn} ${skillFilter === 'reading' ? styles.active : ''}`}
                  onClick={() => setSkillFilter('reading')}
                >
                  {t('nav.reading')} ({skillCounts.reading})
                </button>
                <button
                  className={`${styles.filterBtn} ${skillFilter === 'writing' ? styles.active : ''}`}
                  onClick={() => setSkillFilter('writing')}
                >
                  {t('nav.writing')} ({skillCounts.writing})
                </button>
                <button
                  className={`${styles.filterBtn} ${skillFilter === 'speaking' ? styles.active : ''}`}
                  onClick={() => setSkillFilter('speaking')}
                >
                  {t('nav.speaking')} ({skillCounts.speaking})
                </button>
                <button
                  className={`${styles.filterBtn} ${skillFilter === 'grammar' ? styles.active : ''}`}
                  onClick={() => setSkillFilter('grammar')}
                >
                  {t('nav.grammar')} ({skillCounts.grammar})
                </button>
                <button className={`${styles.filterBtn} ${skillFilter === 'fullTest' ? styles.active : ''}`} aria-pressed={skillFilter==='fullTest'} onClick={()=>setSkillFilter('fullTest')}>{t('nav.fullTest')} ({dashboard?.fullTests?.completed ?? 0})</button>
              </div>
            </div>

            {skillFilter !== 'all' && skillFilter !== 'fullTest' && (
              <div className={styles.filterRow}>
                <span className={styles.filterLabel}>{t('dashboard.part')}:</span>
                <div className={styles.filterBtnGroup}>
                  {['all', 'full', 'part1', 'part2', 'part3', 'part4'].map(part => {
                    if (skillFilter === 'grammar' && (part === 'part3' || part === 'part4')) return null;

                    let label = part;
                    if (part === 'all') label = t('dashboard.all');
                    if (part === 'full') label = t('dashboard.fullTest');
                    if (part.startsWith('part')) label = t('common.part', { number: part.replace('part', '') });

                    return (
                      <button
                        key={part}
                        className={`${styles.filterBtn} ${partFilter === part ? styles.active : ''}`}
                        onClick={() => setPartFilter(part)}
                      >
                        {ui(label)}
                        {part !== 'all' && partCounts[part] !== undefined && (
                          ui("({{value0}})", {value0:(partCounts[part])})
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className={styles.filterRow}>
              <span className={styles.filterLabel}>{t('dashboard.time')}:</span>
              <div className={styles.filterBtnGroup}>
                <button
                  className={`${styles.filterBtn} ${dateFilter === 'all' ? styles.active : ''}`}
                  onClick={() => setDateFilter('all')}
                >
                  {t('dashboard.allTime')}
                </button>
                <button
                  className={`${styles.filterBtn} ${dateFilter === '7' ? styles.active : ''}`}
                  onClick={() => setDateFilter('7')}
                >
                  {t('dashboard.last7')}
                </button>
                <button
                  className={`${styles.filterBtn} ${dateFilter === '30' ? styles.active : ''}`}
                  onClick={() => setDateFilter('30')}
                >
                  {t('dashboard.last30')}
                </button>
                <button
                  className={`${styles.filterBtn} ${dateFilter === '90' ? styles.active : ''}`}
                  onClick={() => setDateFilter('90')}
                >
                  {t('dashboard.quarter')}
                </button>
              </div>
            </div>
          </div>


          <div className={styles.chartsSection} style={skillFilter==='fullTest'?{gridTemplateColumns:'minmax(0,1fr)'}:undefined}>
            <div className={styles.chartContainerFull}>
              <h3>{t(skillFilter==='fullTest'?'fullHistory.trend':'dashboard.scoreOverTime')}</h3>
              <div className={styles.chartWrapper}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={skillFilter==='fullTest' ? dashboard?.fullTests?.trend : scoreOverTimeData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" />
                    {skillFilter==='fullTest'?<YAxis domain={[1,5]} ticks={[1,2,3,4,5]} tickFormatter={n=>['','A1','A2','B1','B2','C'][n]}/>:<YAxis domain={[0,100]}/>}
                    <Tooltip formatter={skillFilter === 'fullTest' ? value => [['', 'A1', 'A2', 'B1', 'B2', 'C'][value], t('nav.fullTest')] : undefined} />
                    <Legend formatter={value => t(`nav.${value}`, { defaultValue: value })} />
                    {(skillFilter === 'all' ? Object.keys(SKILL_COLORS) : [skillFilter]).map(skill => (
                      <Line key={skill} type="monotone" dataKey={skill} stroke={SKILL_COLORS[skill] ?? SKILLS.FULL_TEST.color} strokeWidth={2} activeDot={{ r: 8 }} connectNulls />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {skillFilter !== 'fullTest' && <div className={styles.chartContainerFull}>
              <h3>{t('dashboard.skillDistribution')}</h3>
              <div className={styles.chartWrapper}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={skillDistData} cx="50%" cy="50%" innerRadius={60} outerRadius={100} paddingAngle={5} dataKey="value" label>
                      {skillDistData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={SKILL_COLORS[entry.name] || '#8884d8'} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend formatter={value => t(`nav.${value}`, { defaultValue: value })} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>}
          </div>

          <h2 className={styles.sectionTitle}>{t('dashboard.activityDetails')}</h2>
          <div className={styles.detailGrid}>
          <section className={styles.recent}>
            <h2>{t('dashboard.skillScores')}</h2>
            <p>{t('dashboard.latestScale')}</p>
            {['SPEAKING', 'LISTENING', 'GRAMMAR_VOCAB', 'READING', 'WRITING'].map(component => {
              const score = dashboard?.skillScores?.[component];
              return <div key={component} className={styles.scoreRow} style={{'--skill-color': SKILLS[component].color}}>
                <SkillIcon component={component} size={22} /><strong>{t('fullTestAdmin.' + component)}</strong>
                <SkillScoreBar score={score} />
                <b>{score == null ? 'N/A' : new Intl.NumberFormat(i18n.language, {maximumFractionDigits: 1}).format(score) + '/50'}</b>
              </div>;
            })}
          </section>
          <section className={styles.recent}>
            <h2><Link to="/profile/history">{t('dashboard.recentActivity')} <ArrowUpRight size={20} aria-hidden="true" /></Link></h2>
            {recent?.map(item => <div className={styles.activityRow} key={item.attemptId}>
              <span className={styles.activityIcon} style={{'--skill-color': SKILLS[item.component]?.color ?? 'var(--brand)'}}><SkillIcon component={item.component ?? 'FULL_TEST'} size={22}/></span>
              <div><strong>{item.title || t('profile.history')}</strong>
                <small>{activityDate(item) && new Date(activityDate(item)).toLocaleDateString(i18n.language)}</small></div>
              <b>{item.component === 'FULL_TEST' ? item.estimatedCefr ?? 'N/A' :
                item.score != null && item.maxScore > 0 ? item.score + '/' + item.maxScore : item.estimatedCefr ?? 'N/A'}</b>
            </div>)}
            {recent?.length === 0 && <p>{t('dashboard.noData')}</p>}
            {recent === undefined && <p role="status">{t('dashboard.loadError')}</p>}
          </section>
          </div>
        </div>
      </div>
    </div>
  );
}
