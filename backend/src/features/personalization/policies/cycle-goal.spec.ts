import { assessCycleGoal, FullTestEvidence } from './cycle-goal';
import { Measurement } from './cycle-measurement';

const skill = (component: string, cefr: string | null, status = 'FULL') => ({
  component, cefr, status, score50: cefr ? 40 : null, scoringVersion: null,
  deltaPrev: null, deltaBaseline: null, trendPrev: null, trendBaseline: null,
});
const week = (n: number, levels: Record<string, [string | null, string?]>): Measurement => ({
  version: 'cycle-measure-v1', measuredAt: '2026-12-01T00:00:00Z', week: n, parts: [],
  skills: Object.entries(levels).map(([c, [cefr, status]]) => skill(c, cefr, status)) as Measurement['skills'],
});
const exam = (cefr: string): FullTestEvidence => ({
  id: 'x', submittedAt: '2026-11-01T00:00:00Z', status: 'COMPLETE',
  components: ['LISTENING', 'READING', 'WRITING', 'SPEAKING'].map(component => ({ component, cefr, scaleScore: 40, scoringVersion: null })) as FullTestEvidence['components'],
});
const allB2 = week(8, { LISTENING: ['B2'], READING: ['B2'], WRITING: ['B2'], SPEAKING: ['B2'], GRAMMAR_VOCAB: [null] });

it('Full Test cũ hơn tuần đo gần nhất không che kết quả đo tuần', () => {
  expect(assessCycleGoal('B2', allB2, exam('B1'), 4)).toBe('REACHED');
});
it('Full Test cùng tuần hoặc mới hơn được ưu tiên', () => {
  expect(assessCycleGoal('B2', allB2, exam('B1'), 8)).toBe('NOT_REACHED');
  expect(assessCycleGoal('B2', null, exam('B2'), 1)).toBe('REACHED');
});
it('có kỹ năng đo được dưới mục tiêu thì chưa đạt dù kỹ năng khác thiếu dữ liệu', () => {
  const mixed = week(3, { LISTENING: ['B2'], READING: ['A2'], WRITING: [null, 'PARTIAL'], SPEAKING: ['B2'], GRAMMAR_VOCAB: [null] });
  expect(assessCycleGoal('B2', mixed, null)).toBe('NOT_REACHED');
  const missing = week(3, { LISTENING: ['B2'], READING: ['B2'], WRITING: [null, 'PARTIAL'], SPEAKING: ['B2'], GRAMMAR_VOCAB: [null] });
  expect(assessCycleGoal('B2', missing, null)).toBe('INSUFFICIENT_DATA');
});
