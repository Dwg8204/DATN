import { Logger } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { ComponentResult, CoreReference, fullTestResult } from './full-test.policy';

const childrenQuery = `SELECT a.component,a.id AS "attemptId",a.assessment_revision AS revision,
  a.status='SUBMITTED' AS submitted,a.grading_status AS "gradingStatus",a.score::float8 AS score,
  a.max_score::float8 AS "maxScore",a.estimated_cefr AS "estimatedCefr",
  a.result->>'scorePolicy' AS "scorePolicy",coalesce(a.result->>'method','UNASSESSED') AS method,
  (a.component='WRITING' OR (a.component='SPEAKING' AND NOT (a.result ? 'manualRetryUsed')
    AND EXISTS(SELECT 1 FROM speaking_grading_jobs j WHERE j.attempt_id=a.id AND j.status='FAILED'))) AS "canRetry",
  a.started_at AS "startedAt",a.submitted_at AS "submittedAt",a.expires_at AS "expiresAt",
  jsonb_array_length(coalesce(a.result#>'{assistance,revealedKeys}','[]'::jsonb))>0 AS assisted,
  CASE WHEN a.component='WRITING' AND jsonb_typeof(a.result#>'{writing,taskRatings}')='array'
    THEN (a.result#>'{writing,taskRatings}') @> '[{"hasLanguage":true}]'::jsonb
    ELSE EXISTS(SELECT 1 FROM jsonb_array_elements(a.result->'items') item
    WHERE item->>'outcome' IN ('CORRECT','INCORRECT','ASSESSED') AND
    (a.component<>'SPEAKING' OR (item->'assessment' IS NOT NULL AND
      NOT (coalesce(item#>'{assessment,qualityFlags}','[]'::jsonb) ?| ARRAY['NO_SPEECH','INSUFFICIENT_EVIDENCE'])))) END AS "hasEvidence"
  FROM test_attempts a WHERE full_test_attempt_id=$1 ORDER BY a.started_at,a.id`;

export async function readEndedResult(manager: EntityManager, id: string) {
  const rows: ComponentResult[] = await manager.query(childrenQuery, [id]);
  return fullTestResult(rows.filter(row => row.submitted), {mean:null, sd:null, n:0, computedAt:new Date().toISOString(), source:'APTIMATE'});
}

// Caller holds the parent row lock. Child updates queue it again after this transaction commits.
export async function aggregateResult(manager: EntityManager, id: string, reference: CoreReference) {
  const children: ComponentResult[] = await manager.query(childrenQuery, [id]);
  const result = fullTestResult(children, reference);
  const waiting = children.some((c) => ['PROCESSING', 'QUEUED'].includes(c.gradingStatus));
  const failed = children.some((c) => ['FAILED', 'PARTIAL_FAILED'].includes(c.gradingStatus));
  const status = waiting ? 'PROCESSING' : failed ? 'PARTIAL_FAILED' : 'COMPLETED';
  await manager.query(
    `UPDATE test_attempts SET result=$2,estimated_cefr=$3,score=$4,max_score=$5,
    grading_status=$6,assessment_revision=assessment_revision+1,updated_at=now(),
    completed_at=CASE WHEN $6::grading_status='COMPLETED' AND $7 THEN coalesce(completed_at,now()) ELSE NULL END
    WHERE id=$1`,
    [
      id,
      result,
      result.overallCefr,
      result.total.score,
      result.total.shown ? 200 : null,
      status,
      result.status === 'COMPLETE' || (result.status === 'ASSISTED' && result.total.shown),
    ],
  );
  if (!waiting) {
    await manager.query(
      `WITH notice AS (
      INSERT INTO notifications(title,content,type,channel,audience_type,action_path,status,scheduled_at,dedupe_key)
      SELECT CASE WHEN feedback_locale='en' THEN 'Full Test results' ELSE 'Kết quả bài tổng hợp' END,
        CASE WHEN $2 AND feedback_locale='en' THEN 'Review your sections and retry grading where available.' WHEN $2 THEN 'Hãy xem từng phần và thử chấm lại nếu có thể.' WHEN feedback_locale='en' THEN 'Your Full Test results are ready.' ELSE 'Bài tổng hợp của bạn đã có kết quả.' END,
        'TEST_RESULT','IN_APP','SELECTED_USERS','/full-test/result/'||id::text,'SCHEDULED',now(),'full-test:'||id::text
      FROM test_attempts WHERE id=$1 ON CONFLICT(dedupe_key) DO NOTHING RETURNING id)
      INSERT INTO notification_recipients(notification_id,user_id,delivery_status)
      SELECT notice.id,a.student_id,'PENDING' FROM notice,test_attempts a WHERE a.id=$1`,
      [id, failed || result.status === 'INSUFFICIENT'],
    );
  }
  return { result, gradingStatus: status };
}

const retries = new Map<string, number>();
const logger = new Logger('FullTestAggregation');
export async function aggregateQueued(db: DataSource, reference: CoreReference | (() => Promise<CoreReference>)) {
  for (const [id, until] of retries) if (until <= Date.now()) retries.delete(id);
  const rows: { id: string }[] = await db.query(`SELECT id FROM test_attempts WHERE component='FULL_TEST'
    AND status='SUBMITTED' AND grading_status='QUEUED' AND NOT(id=ANY($1::uuid[])) ORDER BY updated_at,id LIMIT 50`, [[...retries.keys()]]);
  let cached: CoreReference | undefined;
  for (const { id } of rows) {
    try {
      await db.transaction(async manager => {
        const [row] = await manager.query(`SELECT result->'coreReference' AS reference FROM test_attempts
          WHERE id=$1 AND grading_status='QUEUED' AND status='SUBMITTED' FOR UPDATE SKIP LOCKED`, [id]);
        if (row) await aggregateResult(manager, id, row.reference ?? (cached ??= typeof reference === 'function' ? await reference() : reference));
      });
    } catch (error) {
      retries.set(id, Date.now() + 60_000);
      logger.error('Failed to aggregate Full Test ' + id, error instanceof Error ? error.stack : undefined);
    }
  }
}
