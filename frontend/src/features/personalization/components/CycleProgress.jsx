import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import styles from './CycleProgress.module.css';

const skills = ['READING','LISTENING','WRITING','SPEAKING','GRAMMAR_VOCAB'];

export default function CycleProgress({cycle,report=false}) {
  const {t,i18n}=useTranslation();
  const [selected,setSelected]=useState('READING');
  const selectId=useId();
  if(!cycle) return null;
  const label=key=>t('personalizationCycle.'+key);
  const skill=component=>t('personalization.skills.'+component);
  const number=value=>value==null?label('unavailable'):value.toLocaleString(i18n.language,{maximumFractionDigits:2});
  const trend=value=>value ? label({'TĂNG':'up','GIẢM':'down','GIỮ':'hold'}[value]) : label('unavailable');
  const delta=value=>value==null?label('unavailable'):(value>0?'+':'')+number(value);
  const measured=cycle.measurement;
  const chart=cycle.history.map(m=>({week:m.week,score:m.skills.find(s=>s.component===selected)?.score50 ?? null}));
  const focus=cycle.decision?.focusParts ?? [];
  // Bản ghi cũ lưu sẵn câu tiếng Việt, bản mới lưu mã lý do để dịch.
  const reason=r=>i18n.exists('personalizationCycle.reasons.'+r.reason)?t('personalizationCycle.reasons.'+r.reason,{gap:number(r.gap),target:cycle.target}):r.reason;
  const status=s=>s.component==='GRAMMAR_VOCAB'?label('notApplicable'):s.status==='PARTIAL'?label('partial'):s.status==='STALE'?label('stale'):s.cefr ?? label('unavailable');
  return <>
    {!report && <section className={styles.card}>
      <h2>{label('thisWeek')}</h2>
      {cycle.decision ? <>
        {cycle.decision.focusSkills.map(s=><p key={s.component}><strong>{skill(s.component)}</strong> · {reason(s)}</p>)}
        {focus.map(p=><p key={p.component+p.part}>{skill(p.component)} · Part {p.part} · {label(p.mode)}. {reason(p)}</p>)}
        {!focus.length && <p>{label('noFocus')}</p>}
        {cycle.checkpoint && <p>{label('checkpoint')} <time dateTime={cycle.checkpoint}>{new Date(cycle.checkpoint+'T00:00:00').toLocaleDateString(i18n.language)}</time></p>}
      </> : <p>{label('pending')}</p>}
    </section>}
    <section className={styles.card}>
      <h2>{label(report?'bySkill':'progress')}</h2>
      <p>{label('target')} <strong>{cycle.target}</strong> · {label(cycle.status)}</p>
      {!report && chart.length>0 && <>
        <label htmlFor={selectId}>{label('skill')}</label>{' '}
        <select id={selectId} value={selected} onChange={event=>setSelected(event.target.value)}>
          {skills.map(s=><option key={s} value={s}>{skill(s)}</option>)}
        </select>
        <div className={styles.chart} role="img" aria-label={label('chart')+' · '+skill(selected)}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chart} margin={{top:18,right:20,bottom:6,left:0}}>
              <CartesianGrid strokeDasharray="3 3" vertical={false}/>
              <XAxis dataKey="week" tickFormatter={n=>label('week')+' '+n}/>
              <YAxis domain={[0,50]} width={30}/><Tooltip formatter={value=>[number(value)+'/50',skill(selected)]}/>
              {cycle.thresholds[selected]!=null && <ReferenceLine y={cycle.thresholds[selected]} stroke="var(--color-text-secondary, currentColor)" strokeDasharray="5 4" label={cycle.target}/>}
              <Line dataKey="score" stroke="var(--color-primary, currentColor)" strokeWidth={2} dot isAnimationActive={false} connectNulls={false}/>
            </LineChart>
          </ResponsiveContainer>
        </div>
      </>}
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
    </section>
  </>;
}
