import * as Joi from 'joi';
import { addDays, localDay, dayNumber } from '../policies/calendar';
import { EntityManager } from 'typeorm';
import { APTIS_GENERAL_BANDS, APTIS_GENERAL_CUT_SCORES } from '../../test-attempts/policies/aptis-general-cut-scores';
import { LearningGoalRow } from '../types/personalization.type';
import { decideCycle } from '../policies/cycle-decision';
import { readCycleDecision } from '../policies/checkpoint-selection';
import { readBaseline, readMeasurement } from '../policies/cycle-measurement';
import { assessCycleGoal, compareFullTest, FullTestEvidence, usesCycleGoal } from '../policies/cycle-goal';

export async function loadCycleProgress(manager:EntityManager,goal:LearningGoalRow,asOf:Date,week?:number):Promise<CycleProgress|null> {
  if(!usesCycleGoal(goal)) return null;
  const plans=await manager.query<Array<{week_index:number;measurement:unknown;decision:unknown;ends_on:string;week_end:Date;checkpoint:string|null}>>(`SELECT week_index,measurement,decision,ends_on::text AS ends_on,
    ((ends_on+1)::timestamp AT TIME ZONE $4)-interval '1 millisecond' AS week_end,
    (SELECT min(i.scheduled_on)::text FROM study_plan_items i WHERE i.plan_id=p.id AND i.reason='CHECKPOINT') AS checkpoint
    FROM study_plans p WHERE user_id=$1 AND goal_id=$2 AND ($3::int IS NULL OR week_index<=$3+1)
    ORDER BY week_index`,[goal.user_id,goal.id,week ?? null,goal.timezone]);
  const history=plans.filter(p=>p.measurement && (week===undefined || p.week_index<=week)).map(p=>readMeasurement(p.measurement))
    .filter(m=>new Date(m.measuredAt)<=asOf);
  const measurement=history.at(-1) ?? null;
  const baseline=goal.baseline_profile?.estimate ? readBaseline(goal.baseline_profile.estimate) : null;
  const calendarWeek=Math.floor((dayNumber(localDay(asOf,goal.timezone))-dayNumber(goal.start_date))/7)+1;
  const current=plans.find(p=>p.week_index===(week===undefined ? calendarWeek : week+1));
  const stored=current?.decision ? readCycleDecision(current.decision) : null;
  const previousPlan=plans.find(p=>p.week_index===week);
  const decision=week!==undefined && measurement?.week===week && (!stored || stored.basedOnWeek!==week)
    ? decideCycle(measurement,goal.target_cefr,asOf,history.at(-2) ?? baseline ?? undefined,
        previousPlan?.decision ? readCycleDecision(previousPlan.decision) : undefined)
    : stored;
  const until=week===undefined ? goal.duration_days : Math.min(week*7,goal.duration_days);
  const exams=await manager.query(`SELECT a.id,a.submitted_at,a.result->>'status' AS status,
    (SELECT jsonb_agg(jsonb_build_object('component',c->>'component','cefr',c->>'cefr','scaleScore',c->'scaleScore',
    'scoringVersion', CASE c->>'component' WHEN 'WRITING' THEN coalesce(child.result#>>'{writing,metadata,gradingRelease}',child.result#>>'{writing,metadata,promptVersion}')
    WHEN 'SPEAKING' THEN coalesce(child.result#>>'{speaking,gradingRelease}',child.result#>>'{speaking,version}') END))
    FROM jsonb_array_elements(a.result->'components') c LEFT JOIN test_attempts child ON child.full_test_attempt_id=a.id
    AND child.component::text=c->>'component') AS components
    FROM test_attempts a WHERE a.student_id=$1 AND a.component='FULL_TEST' AND a.purpose='EXAM' AND a.status='SUBMITTED'
    AND a.result->>'policyVersion'='fulltest-cefr-v1' AND a.submitted_at>=($2::date::timestamp AT TIME ZONE $3)
    AND a.submitted_at<(($2::date+$4::int)::timestamp AT TIME ZONE $3) AND a.submitted_at<=$5
    ORDER BY a.submitted_at DESC,a.id`,[goal.user_id,goal.start_date,goal.timezone,until,asOf]);
  const fullTests:FullTestEvidence[]=exams.map((e:{id:string;submitted_at:Date;status:string;components:FullTestEvidence['components']|null})=>
    ({id:e.id,submittedAt:e.submitted_at.toISOString(),status:e.status,components:e.components ?? []}));
  const eligible=fullTests.find((f:FullTestEvidence)=>f.status==='COMPLETE') ?? null;
  const examWeek=(f:FullTestEvidence)=>Math.floor((dayNumber(localDay(new Date(f.submittedAt),goal.timezone))-dayNumber(goal.start_date))/7)+1;
  const fullWeek=eligible ? examWeek(eligible) : null;
  const status=assessCycleGoal(goal.target_cefr,measurement,eligible,fullWeek);
  const fullFirst=!!eligible && (!measurement || fullWeek! >= measurement.week);
  // Ngày đạt là ngày cuối tuần đo, không phải lúc chốt bản đo sau hạn làm bù.
  const weekEnd=plans.find(p=>p.week_index===measurement?.week)?.week_end;
  const weeklyReachedAt=measurement ? (weekEnd
    ? new Date(Math.min(new Date(measurement.measuredAt).getTime(),new Date(weekEnd).getTime())).toISOString()
    : measurement.measuredAt) : null;
  const thresholds=Object.fromEntries(Object.entries(APTIS_GENERAL_CUT_SCORES).map(([key,cuts])=>
    [key,cuts[APTIS_GENERAL_BANDS.indexOf(goal.target_cefr)]]));
  const result={version:'cycle-progress-v1' as const,week:current?.week_index ?? null,checkpoint:current?.checkpoint ?? null,
    decision,
    target:goal.target_cefr,thresholds,history,measurement,baseline,status,
    reachedAt:status==='REACHED' ? (fullFirst ? eligible!.submittedAt : weeklyReachedAt ?? eligible?.submittedAt ?? null) : null,
    fullTests:fullTests.filter(f=>week===undefined || localDay(new Date(f.submittedAt),goal.timezone)>=addDays(goal.start_date,(week-1)*7)).map(f=>{
      const weekly=history.filter(m=>m.week<=examWeek(f)).at(-1) ?? null;
      return {...compareFullTest(f,weekly,baseline),comparisonWeek:weekly?.week ?? null};
    })};
  validateCycleProgress(result);
  return result;
}
export interface CycleProgress {
  version:'cycle-progress-v1'; week:number|null; checkpoint:string|null;
  target:LearningGoalRow['target_cefr']; thresholds:Record<string,number>;
  decision:ReturnType<typeof readCycleDecision>|null; history:ReturnType<typeof readMeasurement>[];
  measurement:ReturnType<typeof readMeasurement>|null; baseline:ReturnType<typeof readBaseline>|null;
  status:ReturnType<typeof assessCycleGoal>; reachedAt:string|null;
  fullTests:(ReturnType<typeof compareFullTest> & {comparisonWeek:number|null})[];
}

const compareSchema=Joi.object({delta:Joi.number().allow(null).required(),trend:Joi.string().valid('TĂNG','GIỮ','GIẢM',null).required()});
const progressShape=Joi.object({
  version:Joi.string().valid('cycle-progress-v1').required(),week:Joi.number().integer().positive().allow(null).required(),
  checkpoint:Joi.string().isoDate().allow(null).required(), target:Joi.string().valid(...APTIS_GENERAL_BANDS).required(),
  thresholds:Joi.object().pattern(Joi.string().valid(...Object.keys(APTIS_GENERAL_CUT_SCORES)),Joi.number().min(0).max(50)).required(),
  history:Joi.array().required(),measurement:Joi.object().allow(null).required(),baseline:Joi.object().allow(null).required(),
  decision:Joi.object().allow(null).required(),status:Joi.string().valid('REACHED','NOT_REACHED','INSUFFICIENT_DATA').required(),
  reachedAt:Joi.string().isoDate().allow(null).required(),fullTests:Joi.array().items(Joi.object({
    id:Joi.string().uuid().required(),submittedAt:Joi.string().isoDate().required(),status:Joi.string().valid('COMPLETE','ASSISTED','WAITING_AI','INSUFFICIENT').required(),
    comparisonWeek:Joi.number().integer().allow(null).required(),components:Joi.array().items(Joi.object({
      component:Joi.string().valid('GRAMMAR_VOCAB',...Object.keys(APTIS_GENERAL_CUT_SCORES)).required(),scaleScore:Joi.number().min(0).max(50).allow(null).required(),
      cefr:Joi.string().valid(...APTIS_GENERAL_BANDS,null).required(),scoringVersion:Joi.string().allow(null).required(),
      baseline:compareSchema.required(),measurement:compareSchema.required(),
    })).required(),
  })).required(),
}).required();
export function validateCycleProgress(value:unknown):asserts value is CycleProgress {
  Joi.assert(value,progressShape,{convert:false});
  const cycle=value as CycleProgress;
  cycle.history.forEach(readMeasurement);
  if(cycle.measurement) readMeasurement(cycle.measurement);
  if(cycle.baseline) readBaseline(cycle.baseline);
  if(cycle.decision) readCycleDecision(cycle.decision);
}
