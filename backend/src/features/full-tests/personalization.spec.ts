import { ConfigService } from '@nestjs/config';
import { EntityManager } from 'typeorm';
import {
  availableOnUnfrozenDays,
  PlanCandidate,
} from '../personalization/policies/rule-plan';
import { RetrievalCandidatesService } from '../personalization/services/retrieval-candidates.service';
import { QuestionSearchService } from '../retrieval/question-search.service';

it('keeps standalone work available when a frozen day already includes a Full Test', () => {
  const pool: PlanCandidate[] = [
    {
      activityType: 'TEST',
      candidateId: 'full',
      testId: 'full',
      purpose: 'EXAM',
      component: 'FULL_TEST',
      title: 'Full Test',
    },
    { activityType: 'VOCAB_REVIEW', candidateId: 'vocab', targetCount: 10 },
  ];
  expect(availableOnUnfrozenDays(pool, [])).toEqual(pool);
  expect(availableOnUnfrozenDays(pool, [{ component: 'FULL_TEST' }])).toEqual([
    pool[1],
  ]);
});
it('ignores Full Test parents when recording retrieval gaps', async () => {
  const service = new RetrievalCandidatesService(
    new ConfigService({ PERSONALIZATION_RAG_ENABLED: true }),
    {} as QuestionSearchService,
  );
  const manager = { query: jest.fn() };
  const snapshot = {
    mistakes: { references: [{ component: 'FULL_TEST' }] },
  } as unknown as Parameters<typeof service.rankTests>[2];
  expect(
    (
      await service.rankTests(
        manager as unknown as EntityManager,
        'learner',
        snapshot,
      )
    ).size,
  ).toBe(0);
  expect(manager.query).not.toHaveBeenCalled();
});
