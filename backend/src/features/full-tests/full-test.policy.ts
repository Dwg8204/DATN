import { GrammarTestContentService } from '../grammar-tests/services/grammar-test-content.service';
import { ReadingTestContentService } from '../reading-tests/services/reading-test-content.service';
import { ListeningTestContentService } from '../listening-tests/services/listening-test-content.service';
import { WritingTestContentService } from '../writing-tests/services/writing-test-content.service';
import { SpeakingTestContentService } from '../speaking-tests/services/speaking-test-content.service';
import { AttemptPurpose, AttemptRow, SkillComponent, TestComponent } from '../test-attempts/types/attempt.type';

export const DEFAULT_ORDER = ['GRAMMAR_VOCAB', 'READING', 'LISTENING', 'WRITING', 'SPEAKING'] as const;
export { DURATION_MINUTES } from '../test-attempts/policies/exam-time.policy';
export function validOrder(order: unknown): order is SkillComponent[] {
  return Array.isArray(order) && order.length === DEFAULT_ORDER.length && DEFAULT_ORDER.every(skill => order.includes(skill));
}
export type FullTestAttemptRow = Omit<AttemptRow,'component' | 'snapshot_id' | 'scope' | 'part_number' | 'expires_at' | 'result' | 'test_id' | 'version'> & {
  component: 'FULL_TEST'; snapshot_id: string | null; full_test_attempt_id: null;
  scope: 'FULL_SKILL'; part_number: null; expires_at: null; result: ReturnType<typeof fullTestResult> | null;
};
export interface PinnedTest {
  testId: string; snapshotId: string; title: string; durationMinutes: number;
}
export interface FullTestSnapshot {
  kind: 'FULL_TEST';
  details: { title: string; description?: string; cover?: unknown };
  order: SkillComponent[];
  components: Array<PinnedTest & { component: SkillComponent }>;
}
export interface FullTestProgress {
  kind: 'FULL_TEST'; policyVersion: 'fulltest-flow-v1'; source: 'PRESET' | 'RANDOM' | 'MANUAL';
  set: { testId: string; version: number } | null;
  title: string; order: SkillComponent[]; components: Record<SkillComponent, PinnedTest>;
  currentIndex: number; transition: { after?: SkillComponent; deadline: string } | null;
  endedAt?: string; endedEarly: boolean; practiceExpiresAt: string | null;
}
export interface Candidate {
  component: TestComponent; purpose: AttemptPurpose; scope: string; status: string;
  archived_at: Date | null; is_placement: boolean; published_snapshot_id: string | null; schema_version: number;
}
export function eligible(candidate: Candidate, skill: SkillComponent, purpose: AttemptPurpose, snapshot: unknown): boolean {
  if (candidate.component !== skill || candidate.purpose !== purpose || candidate.scope !== 'FULL_SKILL'
    || candidate.status !== 'PUBLISHED' || candidate.archived_at !== null || candidate.is_placement
    || !candidate.published_snapshot_id || candidate.schema_version !== 1) return false;
  const payload = snapshot as { mode?: string; component?: string; purpose?: string; parts?: Record<number, unknown> } | null;
  if (payload?.mode !== 'full' || !payload.parts || payload.component && payload.component !== skill
    || payload.purpose && payload.purpose !== purpose) return false;
  if (!(skill === 'GRAMMAR_VOCAB' ? [1,2] : [1,2,3,4]).every(part => payload.parts![part])) return false;
  try {
    switch (skill) {
      case 'GRAMMAR_VOCAB': new GrammarTestContentService().assertPublishable(snapshot as Parameters<GrammarTestContentService['assertPublishable']>[0]); break;
      case 'READING': new ReadingTestContentService().assertPublishable(snapshot as Parameters<ReadingTestContentService['assertPublishable']>[0]); break;
      case 'LISTENING': new ListeningTestContentService().assertPublishable(snapshot as Parameters<ListeningTestContentService['assertPublishable']>[0]); break;
      case 'WRITING': new WritingTestContentService().assertPublishable(snapshot as Parameters<WritingTestContentService['assertPublishable']>[0]); break;
      case 'SPEAKING': new SpeakingTestContentService().assertPublishable(snapshot as Parameters<SpeakingTestContentService['assertPublishable']>[0]); break;
    }
    return true;
  } catch {
    return false;
  }
}

type LanguageSkill = Exclude<SkillComponent, 'GRAMMAR_VOCAB'>;
const bands = ['A1','A2','B1','B2','C'] as const;
type Band = typeof bands[number];
const scales: Record<LanguageSkill, { cuts: number[]; sem: number }> = {
  LISTENING: { cuts: [8,16,24,34,42], sem: 3.83 }, READING: { cuts: [8,16,26,38,46], sem: 4.03 },
  SPEAKING: { cuts: [4,16,26,41,48], sem: 3.7 }, WRITING: { cuts: [6,18,26,40,48], sem: 2 },
};
export const fullTestCutScores = Object.fromEntries(Object.entries(scales).map(([skill, scale]) => [skill, scale.cuts]));
export interface CoreReference { mean: number | null; sd: number | null; n: number; computedAt: string; source: 'APTIMATE' }
export interface ComponentResult {
  component: SkillComponent; attemptId: string; revision: number; submitted: boolean; gradingStatus: string;
  score: number | null; maxScore: number | null; method: string; hasEvidence: boolean; assisted: boolean;
  estimatedCefr?: string | null; scorePolicy?: string;
}
function normalized(row: ComponentResult) {
  if (row.gradingStatus !== 'COMPLETED' || !row.submitted || !row.hasEvidence || !['OBJECTIVE','AI'].includes(row.method)
    || row.score === null || row.maxScore === null || !Number.isFinite(row.score) || !Number.isFinite(row.maxScore)
    || row.maxScore <= 0 || row.score < 0 || row.score > row.maxScore) return null;
  if (['WRITING','SPEAKING'].includes(row.component) && row.scorePolicy !== 'aptis-productive-scale-v1') return null;
  return row.score * 50 / row.maxScore;
}
export function fullTestResult(rows: readonly ComponentResult[], reference: CoreReference) {
  const unique = new Set(rows.map(row => row.component));
  if (unique.size !== rows.length || rows.some(row => !DEFAULT_ORDER.includes(row.component))) throw new Error('INVALID_FULL_TEST_COMPONENTS');
  const coreRow = rows.find(row => row.component === 'GRAMMAR_VOCAB');
  const core = coreRow ? normalized(coreRow) : null;
  const highCore = core !== null && reference.n >= 30 && reference.mean !== null && reference.sd !== null
    && Number.isFinite(reference.mean) && Number.isFinite(reference.sd) && reference.sd >= 0 && core >= reference.mean + reference.sd;
  const reasons: string[] = [];
  const components = rows.map(row => {
    const scaleScore = normalized(row);
    let cefrRaw: Band | null = null, cefr: Band | null = null, greyZone = false, adjustedByCore = false, sem: number | null = null;
    if (row.component !== 'GRAMMAR_VOCAB') {
      const scale = scales[row.component];
      sem = scale.sem;
      if (scaleScore !== null) {
        const rank = Math.max(0, scale.cuts.filter(cut => scaleScore >= cut).length - 1);
        cefrRaw = bands[rank];
        greyZone = rank < 4 && scaleScore >= scale.cuts[rank+1] - sem;
        adjustedByCore = greyZone && highCore;
        cefr = bands[rank + Number(adjustedByCore)];
      } else if (row.gradingStatus === 'COMPLETED' && row.method === 'AI' && row.submitted && row.hasEvidence && row.estimatedCefr) {
        const previous = row.estimatedCefr.replace(/^C[12]$/, 'C') as Band;
        if (bands.includes(previous)) cefr = cefrRaw = previous;
      }
    }
    if (scaleScore === null) {
      const reason = ['FAILED','PARTIAL_FAILED'].includes(row.gradingStatus) ? 'AI_FAILED'
        : row.method === 'SIMULATED' ? 'SIMULATED' : row.method === 'UNASSESSED' ? 'NOT_ASSESSED'
        : !row.hasEvidence ? 'NO_EVIDENCE' : row.method === 'AI' && row.scorePolicy !== 'aptis-productive-scale-v1'
          ? 'LEGACY_SCALE' : 'SCORE_UNAVAILABLE';
      reasons.push(row.component + '_' + reason);
    }
    return { ...row, scaleScore, cefrRaw, cefr, greyZone, adjustedByCore, sem };
  });
  const language = components.filter(row => row.component !== 'GRAMMAR_VOCAB');
  const complete = rows.length === 5 && rows.every(row => row.submitted);
  const assisted = rows.some(row => row.assisted);
  const waiting = rows.some(row => ['WRITING','SPEAKING'].includes(row.component) && ['QUEUED','PROCESSING'].includes(row.gradingStatus));
  const levels = language.flatMap(row => row.cefr ? [bands.indexOf(row.cefr)+1] : []);
  const levelAverage = complete && !assisted && !waiting && levels.length === 4 ? levels.reduce((a,b) => a+b,0)/4 : null;
  const overallCefr = levelAverage === null ? null : bands[Math.round(levelAverage)-1];
  const shown = language.length === 4 && language.every(row => row.scaleScore !== null);
  if (!complete) reasons.push('MISSING_COMPONENT');
  if (assisted) reasons.push('HINTS_USED');
  if (reference.n < 30) reasons.push('CORE_REFERENCE_INSUFFICIENT');
  return { method: 'FULL_TEST_AGGREGATE' as const, policyVersion: 'fulltest-cefr-v1' as const,
    status: assisted ? 'ASSISTED' : waiting ? 'WAITING_AI' : overallCefr ? 'COMPLETE' : 'INSUFFICIENT',
    components, reasons, overallCefr, levelAverage, coreReference: { ...reference }, core: { score: core, maxScore: 50 },
    total: { shown, maxScore: 200, score: shown ? language.reduce((sum,row) => sum + row.scaleScore!,0) : null } };
}
