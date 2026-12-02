import { formatDuration } from '../features/test-attempts/utils/attemptTime';

export function catalogAttemptStats(attempt, skill) {
  if (!attempt) return {};
  const { startedAt, submittedAt, score, maxScore, estimatedCefr, attempts } = attempt;
  const scoreLabel = skill === 'grammar-vocab'
    ? (score != null && maxScore > 0 ? Number((score * 50 / maxScore).toFixed(1)) + '/50' : null)
    : estimatedCefr;
  return {
    attempts,
    submitted: submittedAt ? new Date(submittedAt).toLocaleString() : undefined,
    duration: startedAt && submittedAt ? formatDuration(startedAt, submittedAt) : undefined,
    scoreLabel: scoreLabel ?? (['QUEUED', 'PROCESSING'].includes(attempt.gradingStatus) ? null : 'N/A'),
  };
}
