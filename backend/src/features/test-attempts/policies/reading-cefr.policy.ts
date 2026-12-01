import { SkillComponent } from '../types/attempt.type';

type ReadingCefrInput = {
  component: SkillComponent; scope?: string; status: string;
  score?: string | number | null; max_score?: string | number | null;
  result?: { method?: string; scorePolicy?: string; counts?: { correct: number; incorrect: number }; parts?: Array<{ partNumber: number; maxScore: number | null }> } | null;
};

// Table 13, normalized to percentages of the raw maximum. A nonblank score below A1 maps to A1.
import { APTIS_GENERAL_BANDS, APTIS_GENERAL_CUT_SCORES } from './aptis-general-cut-scores';
const bands = APTIS_GENERAL_BANDS.map((level,index)=>({level, minimumPercentage:index===0 ? 0 : APTIS_GENERAL_CUT_SCORES.READING[index]*2}));

/** Response-only estimate, also available for old saved attempts. No regrading. */
export function readingCefrEstimate(attempt: ReadingCefrInput) {
  if (attempt.component !== 'READING' || attempt.scope !== 'FULL_SKILL' || attempt.status !== 'SUBMITTED'
    || attempt.result?.method !== 'OBJECTIVE' || attempt.score == null || attempt.max_score == null) return null;
  const parts = attempt.result.parts;
  if (!Array.isArray(parts) || ![1, 2, 3, 4].every(number => parts.some(part => part.partNumber === number && (part.maxScore ?? 0) > 0))) return null;
  const score = Number(attempt.score), maximum = Number(attempt.max_score);
  if (!Number.isFinite(score) || !Number.isFinite(maximum) || maximum <= 0 || score < 0 || score > maximum) return null;
  if (score === 0 && attempt.result.counts?.correct === 0 && attempt.result.counts.incorrect === 0) return null;
  const percentage = score / maximum * 100;
  const band = [...bands].reverse().find(candidate => percentage >= candidate.minimumPercentage)!;
  return {
    kind: 'PRACTICE_ESTIMATE' as const, policyVersion: 'APTIS_GENERAL_2020_READING', level: band.level,
    bands: bands.map(item => ({ ...item })),
  };
}
