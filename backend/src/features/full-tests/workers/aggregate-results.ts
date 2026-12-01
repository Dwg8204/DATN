import { FullTestSessionsRepository } from '../repositories/full-test-sessions.repository';
import { NotificationsRepository } from '../../notifications/repositories/notifications.repository';
import { Logger } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  ComponentResult,
  CoreReference,
  fullTestResult,
} from '../full-test.policy';

export async function readEndedResult(manager: EntityManager, id: string) {
  const rows: ComponentResult[] = await FullTestSessionsRepository.childResults(
    manager,
    id,
  );
  return fullTestResult(
    rows.filter((row) => row.submitted),
    {
      mean: null,
      sd: null,
      n: 0,
      computedAt: new Date().toISOString(),
      source: 'APTIMATE',
    },
  );
}

// Caller holds the parent row lock. Child attempt updates queue it again after this transaction commits.
export async function aggregateResult(
  manager: EntityManager,
  id: string,
  reference: CoreReference,
) {
  const children: ComponentResult[] =
    await FullTestSessionsRepository.childResults(manager, id);
  const result = fullTestResult(children, reference);
  const waiting = children.some((c) =>
    ['PROCESSING', 'QUEUED'].includes(c.gradingStatus),
  );
  const failed = children.some((c) =>
    ['FAILED', 'PARTIAL_FAILED'].includes(c.gradingStatus),
  );
  const status = waiting
    ? 'PROCESSING'
    : failed
      ? 'PARTIAL_FAILED'
      : 'COMPLETED';
  const [recipient] = await FullTestSessionsRepository.storeAggregate(
    manager,
    id,
    result,
    status,
  );
  if (!waiting) {
    const english = recipient.feedback_locale === 'en';
    const needsReview = failed || result.status === 'INSUFFICIENT';
    await NotificationsRepository.createForUser(manager, {
      title: english ? 'Full Test results' : 'Kết quả bài tổng hợp',
      content: needsReview
        ? english
          ? 'Review your sections and retry grading where available.'
          : 'Hãy xem từng phần và thử chấm lại nếu có thể.'
        : english
          ? 'Your Full Test results are ready.'
          : 'Bài tổng hợp của bạn đã có kết quả.',
      type: 'TEST_RESULT',
      channel: 'IN_APP',
      actionPath: '/full-test/result/' + id,
      dedupeKey: 'full-test:' + id,
      userId: recipient.student_id,
    });
  }
  return { result, gradingStatus: status };
}

const retries = new Map<string, number>();
const logger = new Logger('FullTestAggregation');
export async function aggregateQueued(
  db: DataSource,
  reference: CoreReference | (() => Promise<CoreReference>),
) {
  for (const [id, until] of retries)
    if (until <= Date.now()) retries.delete(id);
  const rows: { id: string }[] = await FullTestSessionsRepository.queued(
    db.manager,
    [...retries.keys()],
  );
  let cached: CoreReference | undefined;
  for (const { id } of rows) {
    try {
      await db.transaction(async (manager) => {
        const [row] = await FullTestSessionsRepository.lockQueued(manager, id);
        if (row)
          await aggregateResult(
            manager,
            id,
            row.reference ??
              (cached ??=
                typeof reference === 'function'
                  ? await reference()
                  : reference),
          );
      });
    } catch (error) {
      retries.set(id, Date.now() + 60_000);
      logger.error(
        'Failed to aggregate Full Test ' + id,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
}
