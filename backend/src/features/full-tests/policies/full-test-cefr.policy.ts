import { APTIS_GENERAL_SEM as standardError } from '../../test-attempts/policies/aptis-general-sem';
import {
  FULL_TEST_COMPONENT_COUNT,
  CORE_REFERENCE_MIN_SAMPLE,
} from '../full-test.constants';
import { SkillComponent } from '../../test-attempts/types/attempt.type';
import { DEFAULT_ORDER } from './full-test-order.policy';
import {
  APTIS_GENERAL_BANDS as bands,
  APTIS_GENERAL_CUT_SCORES as fullTestCutScores,
} from '../../test-attempts/policies/aptis-general-cut-scores';
export { fullTestCutScores };
type Band = (typeof bands)[number];
export interface CoreReference {
  mean: number | null;
  sd: number | null;
  n: number;
  computedAt: string;
  source: 'APTIMATE';
}
export interface ComponentResult {
  component: SkillComponent;
  attemptId: string;
  revision: number;
  submitted: boolean;
  gradingStatus: string;
  score: number | null;
  maxScore: number | null;
  method: string;
  hasEvidence: boolean;
  assisted: boolean;
  estimatedCefr?: string | null;
  scorePolicy?: string;
}
function normalized(row: ComponentResult) {
  if (
    row.gradingStatus !== 'COMPLETED' ||
    !row.submitted ||
    !row.hasEvidence ||
    !['OBJECTIVE', 'AI'].includes(row.method) ||
    row.score === null ||
    row.maxScore === null ||
    !Number.isFinite(row.score) ||
    !Number.isFinite(row.maxScore) ||
    row.maxScore <= 0 ||
    row.score < 0 ||
    row.score > row.maxScore
  )
    return null;
  if (
    ['WRITING', 'SPEAKING'].includes(row.component) &&
    row.scorePolicy !== 'aptis-productive-scale-v1'
  )
    return null;
  return (row.score * 50) / row.maxScore;
}
export function fullTestResult(
  rows: readonly ComponentResult[],
  reference: CoreReference,
) {
  const unique = new Set(rows.map((row) => row.component));
  if (
    unique.size !== rows.length ||
    rows.some((row) => !DEFAULT_ORDER.includes(row.component))
  )
    throw new Error('INVALID_FULL_TEST_COMPONENTS');
  const coreRow = rows.find((row) => row.component === 'GRAMMAR_VOCAB');
  const core = coreRow ? normalized(coreRow) : null;
  const highCore =
    core !== null &&
    reference.n >= CORE_REFERENCE_MIN_SAMPLE &&
    reference.mean !== null &&
    reference.sd !== null &&
    Number.isFinite(reference.mean) &&
    Number.isFinite(reference.sd) &&
    reference.sd >= 0 &&
    core >= reference.mean + reference.sd;
  const reasons: string[] = [];
  const components = rows.map((row) => {
    const scaleScore = normalized(row);
    let cefrRaw: Band | null = null,
      cefr: Band | null = null,
      greyZone = false,
      adjustedByCore = false,
      sem: number | null = null;
    if (row.component !== 'GRAMMAR_VOCAB') {
      const cuts = fullTestCutScores[row.component];
      sem = standardError[row.component];
      if (scaleScore !== null) {
        const rank = Math.max(
          0,
          cuts.filter((cut) => scaleScore >= cut).length - 1,
        );
        cefrRaw = bands[rank];
        greyZone = rank < 4 && scaleScore >= cuts[rank + 1] - sem;
        adjustedByCore = greyZone && highCore;
        cefr = bands[rank + Number(adjustedByCore)];
      } else if (
        row.gradingStatus === 'COMPLETED' &&
        row.method === 'AI' &&
        row.submitted &&
        row.hasEvidence &&
        row.estimatedCefr
      ) {
        const previous = row.estimatedCefr.replace(/^C[12]$/, 'C') as Band;
        if (bands.includes(previous)) cefr = cefrRaw = previous;
      }
    }
    if (scaleScore === null) {
      const reason = ['FAILED', 'PARTIAL_FAILED'].includes(row.gradingStatus)
        ? 'AI_FAILED'
        : row.method === 'SIMULATED'
          ? 'SIMULATED'
          : row.method === 'UNASSESSED'
            ? 'NOT_ASSESSED'
            : !row.hasEvidence
              ? 'NO_EVIDENCE'
              : row.method === 'AI' &&
                  row.scorePolicy !== 'aptis-productive-scale-v1'
                ? 'LEGACY_SCALE'
                : 'SCORE_UNAVAILABLE';
      reasons.push(row.component + '_' + reason);
    }
    return { ...row, scaleScore, cefrRaw, cefr, greyZone, adjustedByCore, sem };
  });
  const language = components.filter(
    (row) => row.component !== 'GRAMMAR_VOCAB',
  );
  const complete =
    rows.length === FULL_TEST_COMPONENT_COUNT &&
    rows.every((row) => row.submitted);
  const assisted = rows.some((row) => row.assisted);
  const waiting = rows.some(
    (row) =>
      ['WRITING', 'SPEAKING'].includes(row.component) &&
      ['QUEUED', 'PROCESSING'].includes(row.gradingStatus),
  );
  const levels = language.flatMap((row) =>
    row.cefr ? [bands.indexOf(row.cefr) + 1] : [],
  );
  const levelAverage =
    complete && !assisted && !waiting && levels.length === 4
      ? levels.reduce((a, b) => a + b, 0) / 4
      : null;
  const overallCefr =
    levelAverage === null ? null : bands[Math.round(levelAverage) - 1];
  const shown =
    language.length === 4 && language.every((row) => row.scaleScore !== null);
  if (!complete) reasons.push('MISSING_COMPONENT');
  if (assisted) reasons.push('HINTS_USED');
  if (reference.n < CORE_REFERENCE_MIN_SAMPLE)
    reasons.push('CORE_REFERENCE_INSUFFICIENT');
  return {
    method: 'FULL_TEST_AGGREGATE' as const,
    policyVersion: 'fulltest-cefr-v1' as const,
    status: assisted
      ? 'ASSISTED'
      : waiting
        ? 'WAITING_AI'
        : overallCefr
          ? 'COMPLETE'
          : 'INSUFFICIENT',
    components,
    reasons,
    overallCefr,
    levelAverage,
    coreReference: { ...reference },
    core: { score: core, maxScore: 50 },
    total: {
      shown,
      maxScore: 200,
      score: shown
        ? language.reduce((sum, row) => sum + row.scaleScore!, 0)
        : null,
    },
  };
}
