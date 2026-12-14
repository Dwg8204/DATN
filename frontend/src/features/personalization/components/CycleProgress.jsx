import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import styles from './CycleProgress.module.css';


export default function CycleProgress({cycle,report=false}) {
  const {t,i18n}=useTranslation();
  if(!cycle) return null;
  const label=key=>t('personalizationCycle.'+key);
  const skill=component=>t('personalization.skills.'+component);
  const number=value=>value==null?label('unavailable'):value.toLocaleString(i18n.language,{maximumFractionDigits:2});
  const trend=value=>value ? label({'TĂNG':'up','GIẢM':'down','GIỮ':'hold'}[value]) : label('unavailable');
  const delta=value=>value==null?label('unavailable'):(value>0?'+':'')+number(value);
  const measured=cycle.measurement;
  const focus=cycle.decision?.focusParts ?? [];
  // Bản ghi cũ lưu sẵn câu tiếng Việt, bản mới lưu mã lý do để dịch.
  const reason=r=>i18n.exists('personalizationCycle.reasons.'+r.reason)?t('personalizationCycle.reasons.'+r.reason,{gap:number(r.gap),target:cycle.target}):r.reason;
  const status=s=>s.component==='GRAMMAR_VOCAB'?label('notApplicable'):s.status==='PARTIAL'?label('partial'):s.status==='STALE'?label('stale'):s.cefr ?? label('unavailable');
  if (!report) {
    const priorities = cycle.decision?.focusSkills ?? [];
    const components = [...new Set([...priorities, ...focus].map(row => row.component))];
    return <section className={styles.card}>
      <h2>{label('thisWeek')}</h2>
      {components.length > 0 && <span className={styles.focusLabel}>{label('trainingFocus')}</span>}
      {components.map(component => {
        const priority = priorities.find(row => row.component === component);
        const parts = focus.filter(row => row.component === component);
        return <div className={styles.focusNote} key={component}>
          <strong>{[skill(component), ...parts.map(row => t('common.part', {number: row.part}))].join(' · ')}</strong>
          {priority && <p>{reason(priority)}</p>}
          {parts.map(row => <p key={row.part}>{parts.length > 1 && t('common.part', {number: row.part}) + ' · '}{label(row.mode)}. {reason(row)}</p>)}
        </div>;
      })}
      {!components.length && <p>{label(cycle.decision ? 'noFocus' : 'pending')}</p>}
      {cycle.checkpoint && <div className={styles.checkpoint}><span>{label('checkpoint')}</span>
        <time dateTime={cycle.checkpoint}>{new Date(cycle.checkpoint+'T00:00:00').toLocaleDateString(i18n.language)}</time>
      </div>}
    </section>;
  }
  return <section className={styles.card}>
      <h2>{label('bySkill')}</h2>
      <p>{label('target')} <strong>{cycle.target}</strong> · {label(cycle.status)}</p>
      {measured ? <div className={styles.scroll}><table>
        <thead><tr>{['skill','score','level','weekChange','baselineChange'].map(k=><th scope="col" key={k}>{label(k)}</th>)}</tr></thead>
        <tbody>{measured.skills.map(s=><tr key={s.component}><th scope="row">{skill(s.component)}</th><td>{number(s.score50)}</td>
          <td>{status(s)}</td><td>{delta(s.deltaPrev)} · {trend(s.trendPrev)}</td><td>{delta(s.deltaBaseline)} · {trend(s.trendBaseline)}</td></tr>)}</tbody>
      </table></div> : <p>{label('pending')}</p>}
      {measured && <details open={report}><summary>{label('parts')}</summary><div className={styles.scroll}><table>
        <thead><tr>{['skill','part','ratio','margin','next'].map(k=><th key={k} scope="col">{label(k)}</th>)}</tr></thead>
        <tbody>{measured.parts.map(p=>{const next=focus.find(f=>f.component===p.component && f.part===p.part);return <tr key={p.component+p.part}>
          <th scope="row">{skill(p.component)}</th><td>{p.part}</td><td>{number(p.ratio*100)}%</td>
          <td>{p.margin==null?label('notApplicable'):'± '+number(p.margin*100)+' '+label('pp')}</td><td>{next?label(next.mode)+'. '+reason(next):label('unavailable')}</td></tr>;})}</tbody>
      </table></div></details>}
      {report && cycle.fullTests.map(exam=><section key={exam.id}>
        <h3><Link to={'/full-test/result/'+exam.id}>Full Test · {new Date(exam.submittedAt).toLocaleDateString(i18n.language)}</Link></h3>
        <p>{label(exam.status)}</p>
        <div className={styles.scroll}><table><thead><tr>{['skill','score','level','vsBaseline','vsWeek'].map(k=><th key={k} scope="col">{label(k)}</th>)}</tr></thead>
        <tbody>{exam.components.map(c=><tr key={c.component}><th scope="row">{skill(c.component)}</th><td>{number(c.scaleScore)}</td><td>{c.cefr ?? label('unavailable')}</td>
          <td>{delta(c.baseline.delta)} · {trend(c.baseline.trend)}</td><td>{delta(c.measurement.delta)} · {trend(c.measurement.trend)}</td></tr>)}</tbody></table></div>
      </section>)}
    </section>;
}
