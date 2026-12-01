import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { RedisCacheService } from '../../../common/cache/redis-cache.service';
import { ApplicationError } from '../../../common/errors/application.error';
import { fullTestCutScores } from '../full-test.policy';
import {
  FullTestSessionsRepository,
  lockSession,
} from '../repositories/full-test-sessions.repository';
import { readCoreReference } from '../core-reference';
import { aggregateResult, readEndedResult } from '../workers/aggregate-results';

@Injectable()
export class FullTestResultsService {
  constructor(
    private readonly db: DataSource,
    private readonly cache: RedisCacheService,
  ) {}
  read(id: string, owner: string) {
    return this.db.transaction(async (manager) => {
      const session = await lockSession(manager, id, owner);
      if (session.status === 'ABANDONED')
        return {
          cutScores: fullTestCutScores,
          result: await readEndedResult(manager, id),
          gradingStatus: 'COMPLETED',
          submittedAt: null,
          component: 'FULL_TEST',
          purpose: session.purpose,
          progress: session.progress,
        };
      if (session.status !== 'SUBMITTED')
        throw new ApplicationError(
          'FULL_TEST_RESULT_LOCKED',
          'Submit all sections first.',
          409,
        );
      const [parent] = await FullTestSessionsRepository.submittedResult(
        manager,
        id,
      );
      const summary =
        parent.gradingStatus === 'QUEUED' || !parent.result
          ? await aggregateResult(
              manager,
              id,
              parent.result?.coreReference ??
                (await readCoreReference(manager, this.cache)),
            )
          : parent;
      return {
        ...summary,
        cutScores: fullTestCutScores,
        submittedAt: parent.submittedAt,
        component: 'FULL_TEST',
        purpose: session.purpose,
        progress: session.progress,
      };
    });
  }
}
