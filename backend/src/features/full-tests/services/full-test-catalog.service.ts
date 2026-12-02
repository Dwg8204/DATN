import { randomInt } from 'node:crypto';
import { RandomDto } from '../dto/catalog.dto';
import { DEFAULT_ORDER } from '../full-test.policy';
import { ApplicationError } from '../../../common/errors/application.error';
import {
  FullTestEligibilityPolicy,
  standaloneEligibilityPolicy,
} from '../policies/full-test-eligibility.policy';
import { FullTestSetsRepository } from '../repositories/full-test-sets.repository';

import { Injectable } from '@nestjs/common';

import { DataSource } from 'typeorm';
import { RedisCacheService } from '../../../common/cache/redis-cache.service';

import { AttemptPurpose } from '../../test-attempts/types/attempt.type';

@Injectable()
export class FullTestCatalogService {
  constructor(
    private readonly db: DataSource,
    private readonly cache: RedisCacheService,
    private readonly eligibility: FullTestEligibilityPolicy = standaloneEligibilityPolicy(),
  ) {}
  async sets(purpose: AttemptPurpose, user?: string) {
    const sets = await this.cache.catalog('full-test-sets', { purpose }, () =>
      FullTestSetsRepository.publishedSets(this.db.manager, purpose),
    );
    const history = user
      ? await FullTestSetsRepository.setHistory(this.db.manager, user, purpose)
      : [];
    return sets.map(({ id, snapshot }) => {
      const last = history.find(
        (entry: { test_id: string }) => entry.test_id === id,
      );
      return {
        id,
        ...snapshot.details,
        order: snapshot.order,
        components: snapshot.components,
        completed: last?.completed ?? [],
        attempts: last?.attempts ?? 0,
        sessionId: last?.id,
        lastResult: last?.attempts ? last.latest_result : null,
        cefr: last?.estimated_cefr,
        startedAt: last?.attempts ? last.latest_started_at : null,
        submittedAt: last?.attempts ? last.latest_submitted_at : null,
        state:
          last?.status === 'IN_PROGRESS'
            ? 'active'
            : last?.attempts
              ? 'done'
              : 'notDone',
      };
    });
  }
  async candidates(purpose: AttemptPurpose, user: string) {
    const pins = await this.cache.catalog(
      'full-test-candidates',
      { purpose },
      () =>
        FullTestSetsRepository.candidates(
          this.db.manager,
          purpose,
          this.eligibility,
        ),
    );
    const rows = await FullTestSetsRepository.candidateAttempts(
      this.db.manager,
      user,
      purpose,
    );
    const counts = new Map<string, number>(
      rows.map((entry: { test_id: string; n: number }) => [
        entry.test_id,
        entry.n,
      ]),
    );
    return pins.map((pin) => ({
      ...pin,
      attempts: counts.get(pin.testId) ?? 0,
      state: counts.has(pin.testId) ? 'done' : 'notDone',
    }));
  }
  async randomPreview(dto: RandomDto, studentId: string) {
    const pool = await this.candidates(dto.purpose, studentId);
    const missing = DEFAULT_ORDER.filter(
      (skill) => !pool.some((row) => row.component === skill),
    );
    if (missing.length)
      throw ApplicationError.withDetails(
        'FULL_TEST_COMPONENT_UNAVAILABLE',
        'Missing eligible tests.',
        409,
        { components: missing },
      );
    return {
      items: DEFAULT_ORDER.flatMap((skill) => {
        const options = pool.filter((row) => row.component === skill);
        const kept = options.find((row) => row.testId === dto.keep?.[skill]);
        const fresh = options.filter((row) => !row.attempts);
        const choices = fresh.length ? fresh : options;
        return kept
          ? [kept]
          : choices.length
            ? [choices[randomInt(choices.length)]]
            : [];
      }),
    };
  }
}
