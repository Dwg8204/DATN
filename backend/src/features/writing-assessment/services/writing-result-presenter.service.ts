import { AssessmentResult } from '../../test-attempts/types/attempt.type';

const proseFields = new Set(['comment', 'overview', 'overallComment', 'rationale', 'reason',
  'explanation', 'suggestions', 'priorities', 'limitations', 'taskIssues']);

// Format only teacher prose. Exact quotations, corrections and machine identifiers
// must remain intact so evidence and per-question navigation still work.
function presentFeedback<T>(value: T, locale: string): T {
  function visit(node: unknown, field: string): unknown {
    if (Array.isArray(node)) return node.map(item => visit(item, field));
    if (node && typeof node === 'object') return Object.fromEntries(Object.entries(node)
      .map(([key, item]) => [key, visit(item, key)]));
    if (typeof node !== 'string' || !proseFields.has(field)) return node;
    const prose = locale === 'vi' && (field === 'overview' || field === 'rationale')
      ? node.replace(/^Writing Part (\d+) · (\d+)\/(\d+) · (\d+)\/(\d+) câu đạt yêu cầu · TM tr\. [\d, –-]*\d(?: · )?/,
        (_, part, score, max, met, total) => 'Ở phần ' + part + ', bạn đáp ứng yêu cầu của ' + met + '/' + total + ' câu và đạt ' + score + '/' + max + ' điểm. ')
      : node;
    return prose.replace(/(?<![\p{L}\p{N}_])(?:(?:câu(?: hỏi)?|question)\s+)?`?p([1-4]):q(\d+)(?::e\d+)?\b`?/giu,
      (_, part: string, question: string) => locale === 'en'
        ? 'question ' + question + ' in Part ' + part
        : 'câu ' + question + ' của phần ' + part);
  }
  return visit(value, '') as T;
}
export function writingSummary(result: AssessmentResult | null, component: string) {
  if (component !== 'WRITING' || !result?.writing) return result;
  const writing = result.writing;
  return {
    ...result,
    scorePolicy: result.scorePolicy ?? 'legacy',
    writing: {
      schemaVersion: writing.schemaVersion,
      scope: writing.scope,
      feedbackLocale: writing.feedbackLocale,
      cefr: presentFeedback(writing.cefr, writing.feedbackLocale),
      summary: presentFeedback(writing.summary, writing.feedbackLocale),
      metadata: writing.metadata,
      taskRatings: writing.taskRatings?.map(row => ({ ...row, rationale: presentFeedback({rationale: row.rationale}, writing.feedbackLocale).rationale })),
      aiCefrOpinion: writing.aiCefrOpinion,
      qualityFlags: writing.qualityFlags,
    },
  };
}
export function writingPart(
  result: AssessmentResult,
  component: string,
  partNumber: number,
  assessmentRevision: number,
) {
  if (component !== 'WRITING' || !result.writing) return undefined;
  return {
    feedbackLocale: result.writing.feedbackLocale,
    assessmentRevision,
    part: presentFeedback(result.writing.details.parts.find((part) => part.partNumber === partNumber) ?? null, result.writing.feedbackLocale),
  };
}
