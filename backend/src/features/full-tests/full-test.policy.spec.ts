import { buildSampleTests } from '../../database/seeds/seed-sample-tests';
import {
  Candidate,
  ComponentResult,
  CoreReference,
  DEFAULT_ORDER,
  standaloneEligibilityPolicy,
  fullTestResult,
  validOrder,
} from './full-test.policy';

const policy = standaloneEligibilityPolicy();
const reference: CoreReference = {
  mean: 30,
  sd: 5,
  n: 30,
  computedAt: '2026-11-30',
  source: 'APTIMATE',
};
function rows(): ComponentResult[] {
  return DEFAULT_ORDER.map((component) => ({
    component,
    attemptId: component,
    revision: 1,
    submitted: true,
    gradingStatus: 'COMPLETED',
    method: ['WRITING', 'SPEAKING'].includes(component) ? 'AI' : 'OBJECTIVE',
    score: component === 'GRAMMAR_VOCAB' ? 35 : 30,
    maxScore: 50,
    hasEvidence: true,
    assisted: false,
    scorePolicy: 'aptis-productive-scale-v1',
  }));
}
describe('Full Test foundation', () => {
  it('accepts any permutation of all five skills exactly once', () => {
    expect(validOrder([...DEFAULT_ORDER].reverse())).toBe(true);
    for (const value of [
      null,
      DEFAULT_ORDER.slice(1),
      [...DEFAULT_ORDER, 'READING'],
      [...DEFAULT_ORDER.slice(1), 'READING'],
    ])
      expect(validOrder(value)).toBe(false);
  });
  it('requires a matching published regular full skill and validated content', () => {
    const test: Candidate = {
      component: 'READING',
      purpose: 'EXAM',
      scope: 'FULL_SKILL',
      status: 'PUBLISHED',
      archived_at: null,
      is_placement: false,
      published_snapshot_id: 'snapshot',
      schema_version: 1,
    };
    const samples = buildSampleTests();
    for (const component of DEFAULT_ORDER) {
      const example = samples.find(
        (row) =>
          row.component === component &&
          row.test.mode === 'full' &&
          row.test.purpose === 'EXAM',
      );
      if (example)
        expect(
          policy.eligible(
            { ...test, component },
            component,
            'EXAM',
            example.test,
          ),
        ).toBe(true);
    }
    const snapshot = samples.find(
      (row) =>
        row.component === 'READING' &&
        row.test.mode === 'full' &&
        row.test.purpose === 'EXAM',
    )!.test;
    expect(policy.eligible(test, 'READING', 'EXAM', snapshot)).toBe(true);
    for (const change of [
      { component: 'FULL_TEST' },
      { purpose: 'PRACTICE' },
      { scope: 'PART' },
      { status: 'DRAFT' },
      { archived_at: new Date() },
      { is_placement: true },
      { published_snapshot_id: null },
      { schema_version: 2 },
    ])
      expect(
        policy.eligible(
          { ...test, ...change } as Candidate,
          'READING',
          'EXAM',
          snapshot,
        ),
      ).toBe(false);
    expect(
      policy.eligible(test, 'READING', 'EXAM', { ...snapshot, parts: {} }),
    ).toBe(false);
  });
  it.each([
    [33.969, false, 'B1'],
    [33.97, true, 'B2'],
    [38, false, 'B2'],
    [50, false, 'C'],
  ])(
    'adjusts exactly within the one-SEM interval at %s',
    (score, adjusted, cefr) => {
      const results = rows();
      results[1].score = Number(score) * 2;
      results[1].maxScore = 100;
      expect(fullTestResult(results, reference).components[1]).toMatchObject({
        adjustedByCore: adjusted,
        cefr,
      });
    },
  );
  it('requires 30 reference learners and Core at mean plus SD', () => {
    const results = rows();
    results[1].score = 34;
    expect(
      fullTestResult(results, { ...reference, n: 29 }).components[1].cefr,
    ).toBe('B1');
    results[0].score = 34.99;
    expect(fullTestResult(results, reference).components[1].cefr).toBe('B1');
  });
  it('rounds half levels up, excludes Core from /200 and hides assisted CEFR', () => {
    const results = rows();
    results[2].score = 34;
    results[4].score = 41;
    expect(fullTestResult(results, reference)).toMatchObject({
      overallCefr: 'B2',
      levelAverage: 3.5,
      total: { score: 135, shown: true },
    });
    results[0].assisted = true;
    expect(fullTestResult(results, reference)).toMatchObject({
      overallCefr: null,
      status: 'ASSISTED',
      total: { shown: true },
    });
  });
  it('handles pending, legacy, incomplete and simulated results', () => {
    const results = rows();
    results[3].gradingStatus = 'QUEUED';
    expect(fullTestResult(results, reference)).toMatchObject({
      status: 'WAITING_AI',
      overallCefr: null,
      total: { shown: false },
    });
    results[3].gradingStatus = 'COMPLETED';
    results[3].scorePolicy = 'legacy';
    results[3].estimatedCefr = 'B1';
    expect(fullTestResult(results, reference).total.shown).toBe(false);
    results[3].method = 'SIMULATED';
    expect(fullTestResult(results, reference).overallCefr).toBeNull();
    expect(fullTestResult(results.slice(1), reference).overallCefr).toBeNull();
  });
});
