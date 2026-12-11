/** AptiMate estimate; the British Council raw-to-scale conversion is proprietary. */
export const PRODUCTIVE_SCALE_VERSION = 'aptis-productive-scale-v1';
type Skill = 'WRITING' | 'SPEAKING';
type Part = 1 | 2 | 3 | 4;
const bands = ['A1', 'A2', 'B1', 'B2', 'C'] as const;
import { APTIS_GENERAL_CUT_SCORES as cuts } from './aptis-general-cut-scores';
const descriptors = [
  ['A0', 'A1.1', 'A1.2', 'ABOVE_A1'],
  ['A0', 'A1.1', 'A1.2', 'A2.1', 'A2.2', 'B1_PLUS'],
  ['BELOW_A2', 'A2.1', 'A2.2', 'B1.1', 'B1.2', 'B2_PLUS'],
  ['BELOW_B1', 'B1.1', 'B1.2', 'B2.1', 'B2.2', 'C1', 'C2'],
] as const;
const targets = { WRITING: [0, 1, 2, 3], SPEAKING: [1, 2, 2, 3] };
export interface TaskRating {
  partNumber: Part;
  taskRating: number;
  ratingDescriptorLevel: string;
  hasLanguage: boolean;
}
export function taskDescriptors(skill: Skill, part: Part): readonly string[] {
  return descriptors[targets[skill][part - 1]];
}
export function validateRating(skill: Skill, rating: TaskRating) {
  const levels = taskDescriptors(skill, rating.partNumber);
  if (!levels || typeof rating.hasLanguage !== 'boolean' || !Number.isInteger(rating.taskRating)
    || rating.taskRating < 0 || rating.taskRating >= levels.length
    || levels[rating.taskRating] !== rating.ratingDescriptorLevel || (!rating.hasLanguage && rating.taskRating !== 0)) {
    throw new Error('Invalid Aptis task rating');
  }
}
function bandPoint(skill: Skill, index: number, fraction: number) {
  const lower = cuts[skill][index];
  return lower + fraction * ((cuts[skill][index + 1] ?? 50) - lower);
}
export function evidencePoint(skill: Skill, rating: TaskRating) {
  if (!rating.hasLanguage) return 0;
  const level = rating.ratingDescriptorLevel;
  if (level === 'C1') return 49;
  if (level === 'C2') return 50;
  if (level === 'A0') return 0;
  if (level === 'BELOW_A2') return bandPoint(skill, 0, .5);
  if (level === 'BELOW_B1') return bandPoint(skill, 1, .5);
  const band = level === 'ABOVE_A1' ? 'A2' : level.slice(0, 2);
  const index = bands.findIndex(value => value === band);
  return bandPoint(skill, index, level.endsWith('.2') ? .75 : .25);
}
export function fullProductiveEstimate(skill: Skill, ratings: readonly TaskRating[]) {
  ratings.forEach(rating => validateRating(skill, rating));
  if (ratings.length !== 4 || new Set(ratings.map(row => row.partNumber)).size !== 4) {
    throw new Error('Full estimate requires four distinct task ratings');
  }
  const evidence = ratings.map(row => ({
    row, target: targets[skill][row.partNumber - 1], point: evidencePoint(skill, row),
  }));
  const achieved = evidence.filter(item => item.row.taskRating >= 3);
  const decision = (achieved.length ? achieved : evidence).sort((a, b) =>
    (achieved.length ? b.target - a.target : 0) || b.point - a.point)[0];
  let point = decision.point;
  if (achieved.length && evidence.some(item => item.target < decision.target && item.row.taskRating <= 2)) {
    const steps = bands.slice(0, 4).flatMap((_, index) => [bandPoint(skill, index, .25), bandPoint(skill, index, .75)]);
    point = [...steps, 49, 50].filter(step => step < point).pop() ?? 0;
  }
  const score = Math.round(point);
  let bandIndex = 0;
  for (let i = 1; i < bands.length; i++) if (score >= cuts[skill][i]) bandIndex = i;
  return { score, maxScore: 50, estimatedCefr: ratings.some(row => row.hasLanguage) ? bands[bandIndex] : null,
    scorePolicy: PRODUCTIVE_SCALE_VERSION };
}

export function scaleQualityFlags(estimate: string | null, opinion: string | null): string[] {
  const rank = (level: string | null) => bands.findIndex(band => band === (level === 'C1' || level === 'C2' ? 'C' : level));
  const computed = rank(estimate), suggested = rank(opinion);
  return computed >= 0 && suggested >= 0 && Math.abs(computed - suggested) > 1 ? ['SCALE_CEFR_MISMATCH'] : [];
}
