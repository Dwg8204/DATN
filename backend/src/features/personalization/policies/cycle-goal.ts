import { dynamicEnabled } from '../../../config/personalization-dynamic';
import { APTIS_GENERAL_BANDS, APTIS_GENERAL_CUT_SCORES } from '../../test-attempts/policies/aptis-general-cut-scores';
import { SkillComponent } from '../../test-attempts/types/attempt.type';
import { LearningGoalRow, TargetCefr } from '../types/personalization.type';
import { cycleTrend, Measurement } from './cycle-measurement';

export function usesCycleGoal(goal: Pick<LearningGoalRow,'baseline_profile'>) {
  const profile = goal.baseline_profile;
  return dynamicEnabled() && !!profile && (profile.estimate === null || profile.estimate?.goalCriterion === 'CEFR');
}
export interface FullTestEvidence {
  id: string;
  submittedAt: string;
  status: string;
  components: {component: SkillComponent; scaleScore: number|null; cefr:string|null; scoringVersion:string|null}[];
}
// Full Test chỉ được ưu tiên khi làm cùng tuần hoặc sau tuần đo gần nhất (fullWeek >= measurement.week).
export function assessCycleGoal(target:TargetCefr, measurement:Measurement|null, full:FullTestEvidence|null, fullWeek:number|null=null) {
  const components=Object.keys(APTIS_GENERAL_CUT_SCORES) as (keyof typeof APTIS_GENERAL_CUT_SCORES)[];
  const complete=full?.status==='COMPLETE' ? full : null;
  const fullFirst=!!complete && (!measurement || (fullWeek ?? Infinity) >= measurement.week);
  const levels=components.map(component=>{
    const measured=measurement?.skills.find(s=>s.component===component);
    const weekly=measured?.status==='FULL' ? measured.cefr : null;
    const exam=complete?.components.find(s=>s.component===component)?.cefr ?? null;
    return fullFirst ? exam ?? weekly : weekly ?? exam;
  });
  const rank=(level:string|null)=>APTIS_GENERAL_BANDS.indexOf(level as TargetCefr);
  // Đã có kỹ năng đo được dưới mục tiêu thì kết luận chưa đạt, không chờ đủ dữ liệu.
  if(levels.some(level=>rank(level)>=0 && rank(level)<rank(target))) return 'NOT_REACHED' as const;
  if(levels.some(level=>rank(level)<0)) return 'INSUFFICIENT_DATA' as const;
  return 'REACHED' as const;
}
export function compareFullTest(full:FullTestEvidence, measurement:Measurement|null, baseline:Measurement|null) {
  return {...full,components:full.components.map(row=>{
    const compare=(source:Measurement|null)=>{
      const skill=source?.skills.find(s=>s.component===row.component);
      const productive=row.component==='WRITING'||row.component==='SPEAKING';
      const delta=skill?.status==='FULL' && skill.score50!==null && row.scaleScore!==null &&
        (!productive || (!!row.scoringVersion && row.scoringVersion===skill.scoringVersion))
        ? row.scaleScore-skill.score50 : null;
      return {delta,trend:cycleTrend(row.component,delta)};
    };
    return {...row,baseline:compare(baseline),measurement:compare(measurement)};
  })};
}
