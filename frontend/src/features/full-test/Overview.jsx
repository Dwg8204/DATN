import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { SKILLS } from '../../constants/skills';
import SkillIcon from '../../components/common/SkillIcon';
import { useAuth } from '../../context/AuthContext';
import { listUrl, order, useResource } from './model';
import { Resume } from './Catalog';
import styles from './Overview.module.css';

const thresholds = {
  LISTENING: [16, 24, 34, 42],
  READING: [16, 26, 38, 46],
  SPEAKING: [16, 26, 41, 48],
  WRITING: [18, 26, 40, 48],
};

function Scoring({ t }) {
  return <section className={styles.scoring}>
    <h2>{t('scoring')}</h2><p>{t('summary')}</p>
    <h3>{t('conversion')}</h3><p>{t('formula')}</p><p>{t('total')}</p>
    <h3 id="fulltest-bands">{t('bands')}</h3><p>{t('lookup')}</p>
    <table aria-labelledby="fulltest-bands"><thead><tr>
      {[t('skill'), 'A2', 'B1', 'B2', 'C'].map(cell => <th scope="col" key={cell}>{cell}</th>)}
    </tr></thead><tbody>{Object.entries(thresholds).map(([key, values]) =>
      <tr key={key}><th scope="row">{t(key)}</th>{values.map((v,i) => <td key={i}>{v}</td>)}</tr>
    )}</tbody></table>
    <h3>{t('borderline')}</h3><p>{t('margin')}</p><p>{t('reference')}</p>
    <h3>{t('overall')}</h3><p>{t('average')}</p>
    <aside className={styles.example}><h4>{t('example')}</h4><p>{t('exampleSkills')}</p><p>{t('exampleTotal')}</p></aside>
    <p>{t('eligibility')}</p>
    <a href="https://www.britishcouncil.org/exam/aptis/practice-materials" target="_blank" rel="noreferrer">{t('source')} <ArrowUpRight size={16}/></a>
  </section>;
}

export default function FullTestOverview() {
  const { t } = useTranslation(undefined, {keyPrefix:'fullTestOverview'});
  const { t: translate } = useTranslation();
  const { user } = useAuth();
  const { data } = useResource('settings');
  const minutes = key => data?.durationMinutes?.[key] ?? SKILLS[key].minutes;
  const minuteLabel = translate('fullTest.min');
  return <article className={styles.page}>
    <h1>{t('title')}</h1>
    <header className={styles.intro}>
      <div><h2>{t('name')}</h2><p>{t('intro')}</p></div>
      <dl><div><dt>{t('duration')}</dt><dd>{order.reduce((sum,key) => sum + minutes(key), 0)} {minuteLabel}</dd></div>
        <div><dt>{t('inTest')}</dt><dd>{t('count', {count:order.length})}</dd></div></dl>
    </header>
    <section><h2>{t('structure')}</h2>
      <ul className={styles.skills}>{order.map(key => <li key={key} style={{'--skill-color':SKILLS[key].color}}>
        <span className={styles.icon}><SkillIcon component={key}/></span>
        <strong>{t(key)}</strong><b>{minutes(key)} {minuteLabel}</b><p>{t(key+'help')}</p>
      </li>)}</ul>
    </section>
    <section><h2>{t('choose')}</h2><div className={styles.modes}>
      {['EXAM','PRACTICE'].map(mode => <section key={mode}><h3>{t(mode)}</h3><p>{t(mode+'help')}</p>
        <div className={styles.links}><Link to={listUrl(mode)}>{t('list')}</Link>
          <Link to={listUrl(mode)+'?source=custom'}>{t('custom')} <ArrowRight size={16}/></Link></div>
        {user && <Resume purpose={mode}/>}
      </section>)}
    </div></section>
    <Scoring t={t}/>
  </article>;
}
