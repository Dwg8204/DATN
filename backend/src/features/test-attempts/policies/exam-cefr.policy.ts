import { APTIS_GENERAL_BANDS, APTIS_GENERAL_CUT_SCORES } from './aptis-general-cut-scores';
import { SkillComponent } from '../types/attempt.type';

export function estimateCefr(component: SkillComponent, score: number, maxScore: number): string | null {
  if (score == null || maxScore == null || maxScore === 0) return null;

  if (component !== 'LISTENING' && component !== 'SPEAKING') return null;
  return APTIS_GENERAL_BANDS[Math.max(0,APTIS_GENERAL_CUT_SCORES[component].filter(cut=>score>=cut).length-1)];
}
