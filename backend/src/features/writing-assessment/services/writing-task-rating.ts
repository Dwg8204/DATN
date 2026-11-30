import { JsonSchema } from '../../../common/ai/ai-provider.interface';
import { AiError } from '../../../common/ai/ai-error';
import { TaskRating, taskDescriptors, validateRating } from '../../test-attempts/policies/aptis-productive-scale';
import { WRITING_TASK_SCALES } from '../rubrics/aptis-writing-scales-v1';
import { assertShape } from './writing-assessment-validator.service';
import type { EvidencePassage } from './writing-evidence-ids';

export function writingRatingProtocol(partNumber: TaskRating['partNumber']) {
  const levels = taskDescriptors('WRITING', partNumber);
  const ratingSchema: JsonSchema = { type: 'object', required: ['taskRating','ratingDescriptorLevel','language','rationale','evidenceIds'],
      properties: { taskRating: { type: 'integer' }, ratingDescriptorLevel: { type: 'string', enum: [...levels] },
        language: { type: 'string', enum: ['PRESENT','NONE'] }, rationale: { type: 'string', minLength: 1, maxLength: 2000 },
        evidenceIds: { type: 'array', maxItems: 5, items: { type: 'string' } } } };
  const prompt = '\nApply this Appendix H scale holistically to the entire Part. Return rating with taskRating, matching ratingDescriptorLevel, language (PRESENT or NONE), rationale in the feedback language and evidenceIds. NONE means no meaningful language. Levels in ascending score order: '
    + levels.join(', ') + '\n' + WRITING_TASK_SCALES[partNumber];
  return { prompt, ratingSchema };
}

export function takeWritingRating(value: unknown, partNumber: TaskRating['partNumber'], catalog: EvidencePassage[]) {
  const { ratingSchema } = writingRatingProtocol(partNumber);
  const row = value as Record<string, unknown>;
  assertShape(row?.rating, ratingSchema);
  const raw = row.rating as { taskRating: number; ratingDescriptorLevel: string; language: string; rationale: string; evidenceIds: string[] };
  const rating = { partNumber, taskRating: raw.taskRating, ratingDescriptorLevel: raw.ratingDescriptorLevel,
    hasLanguage: raw.language === 'PRESENT', rationale: raw.rationale, evidenceIds: raw.evidenceIds };
  try { validateRating('WRITING', rating); } catch { throw new AiError('AI_INVALID_RESPONSE', true, undefined, 'TASK_RATING'); }
  if (rating.hasLanguage && !rating.evidenceIds.length || rating.evidenceIds.some(id => !catalog.some(entry => entry.id === id)))
    throw new AiError('AI_INVALID_RESPONSE', true, undefined, 'TASK_RATING_EVIDENCE');

  delete row.rating;
  return rating;
}
export function blankWritingRating(partNumber: TaskRating['partNumber']) {
  return { partNumber, taskRating: 0, ratingDescriptorLevel: taskDescriptors('WRITING', partNumber)[0],
    hasLanguage: false, rationale: '', evidenceIds: [] };
}
