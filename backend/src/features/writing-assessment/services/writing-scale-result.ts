import { WritingAssessment } from '../contracts/writing-assessment-output';
import {
  fullProductiveEstimate,
  scaleQualityFlags,
  taskDescriptors,
} from '../../test-attempts/policies/aptis-productive-scale';

export function applyWritingScale(input: WritingAssessment) {
  const writing = { ...input, cefr: { ...input.cefr } };
  const ratings = writing.taskRatings;
  const estimate =
    ratings && writing.scope === 'FULL_SKILL'
      ? fullProductiveEstimate('WRITING', ratings)
      : undefined;
  const partScores = ratings?.map((row) => ({
    partNumber: row.partNumber,
    score: row.taskRating,
    maxScore: taskDescriptors('WRITING', row.partNumber).length - 1,
  }));
  if (estimate) {
    writing.aiCefrOpinion = writing.cefr.level;
    writing.qualityFlags = scaleQualityFlags(
      estimate.estimatedCefr,
      writing.aiCefrOpinion,
    );
    if (writing.aiCefrOpinion !== estimate.estimatedCefr) {
      writing.cefr.rationale =
        writing.feedbackLocale === 'vi'
          ? 'Mức CEFR được quy đổi từ điểm từng Part theo thang ước tính AptiMate.'
          : 'The CEFR estimate is calculated from the individual task ratings using the AptiMate scale.';
    }
    if (estimate.estimatedCefr) writing.cefr.reason = null;
    writing.cefr.level = estimate.estimatedCefr;
    writing.cefr.status = estimate.estimatedCefr
      ? 'ESTIMATED'
      : 'INSUFFICIENT_EVIDENCE';
  }
  return {
    writing,
    score: estimate?.score ?? partScores?.[0]?.score ?? null,
    maxScore: estimate?.maxScore ?? partScores?.[0]?.maxScore ?? null,
    partScores,
  };
}
