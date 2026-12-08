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
export function assessCycleGoal(target:TargetCefr, measurement:Measurement|null, full:FullTestEvidence|null) {
  const components=Object.keys(APTIS_GENERAL_CUT_SCORES) as (keyof typeof APTIS_GENERAL_CUT_SCORES)[];
  const useFull=full?.status==='COMPLETE';
  const levels=components.map(component=>{
    const measured=measurement?.skills.find(s=>s.component===component);
    return useFull ? full.components.find(s=>s.component===component)?.cefr :
      measured?.status==='FULL' ? measured.cefr : null;
  });
  if(levels.some(level=>!APTIS_GENERAL_BANDS.includes(level as TargetCefr))) return 'INSUFFICIENT_DATA' as const;
  return levels.every(level=>APTIS_GENERAL_BANDS.indexOf(level as TargetCefr)>=APTIS_GENERAL_BANDS.indexOf(target))
    ? 'REACHED' as const : 'NOT_REACHED' as const;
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
