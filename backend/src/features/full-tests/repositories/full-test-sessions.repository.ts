import {
  ComponentResult,
  fullTestResult,
} from '../policies/full-test-cefr.policy';
import {
  TRANSITION_SECONDS,
  EXPIRE_BATCH,
  AGGREGATE_BATCH,
} from '../full-test.constants';
import { EntityManager } from 'typeorm';
import { ApplicationError } from '../../../common/errors/application.error';
import {
  AttemptPurpose,
  SkillComponent,
} from '../../test-attempts/types/attempt.type';
import { FullTestProgress } from '../full-test.policy';

export interface Session {
  id: string;
  student_id: string;
  purpose: AttemptPurpose;
  status: 'IN_PROGRESS' | 'SUBMITTED' | 'ABANDONED';
  feedback_locale: string;
  revision: number;
  progress: FullTestProgress;
}
export function conflict(message: string): never {
  throw new ApplicationError('FULL_TEST_CONFLICT', message, 409);
}

export async function lockSession(
  manager: EntityManager,
  id: string,
  owner: string,
): Promise<Session> {
  const [session] = await manager.query(
    `SELECT p.progress,p.revision,a.id,a.student_id,a.purpose,a.status,a.feedback_locale FROM attempt_progress p JOIN test_attempts a ON a.id=p.attempt_id
    WHERE a.id=$1 AND a.student_id=$2 AND a.component='FULL_TEST' FOR UPDATE OF p,a`,
    [id, owner],
  );
  if (!session)
    throw new ApplicationError(
      'FULL_TEST_NOT_FOUND',
      'Full Test session not found.',
      404,
    );
  return session;
}

export async function persistSession(manager: EntityManager, session: Session) {
  await manager.query(
    `UPDATE attempt_progress SET progress=$2, revision=revision+1,saved_at=clock_timestamp(),
    sealed_at=CASE WHEN $3='IN_PROGRESS' THEN NULL ELSE clock_timestamp() END WHERE attempt_id=$1`,
    [session.id, session.progress, session.status],
  );
  session.revision++;
  if (session.status !== 'IN_PROGRESS')
    await manager.query(
      `UPDATE test_attempts SET status=$2,submitted_at=CASE WHEN $2::attempt_status='SUBMITTED' THEN
        (SELECT max(submitted_at) FROM test_attempts WHERE full_test_attempt_id=$1) END,
    updated_at=clock_timestamp(),grading_status=CASE WHEN $2::attempt_status='SUBMITTED' THEN 'QUEUED'::grading_status ELSE grading_status END WHERE id=$1`,
      [session.id, session.status],
    );
}

export async function advanceSession(
  manager: EntityManager,
  session: Session,
  skill: SkillComponent,
  submittedAt: Date,
) {
  const submitted: Array<{ component: SkillComponent }> = await manager.query(
    "SELECT component FROM test_attempts WHERE full_test_attempt_id=$1 AND status='SUBMITTED'",
    [session.id],
  );
  const finished = new Set(submitted.map((row) => row.component));
  const next = session.progress.order.findIndex(
    (component) => !finished.has(component),
  );
  session.progress.currentIndex =
    next < 0 ? session.progress.order.length : next;
  session.progress.transition = null;
  if (next < 0) session.status = 'SUBMITTED';
  else if (session.purpose === 'EXAM')
    session.progress.transition = {
      after: skill,
      deadline: new Date(
        submittedAt.getTime() + TRANSITION_SECONDS * 1000,
      ).toISOString(),
    };
  await persistSession(manager, session);
}

export function requireOpen(
  session: Session,
  skill: SkillComponent,
  now: Date,
) {
  if (
    session.status !== 'IN_PROGRESS' ||
    (session.progress.practiceExpiresAt &&
      Date.parse(session.progress.practiceExpiresAt) <= now.getTime())
  )
    conflict('This Full Test session is closed.');
  if (
    session.purpose === 'EXAM' &&
    session.progress.order[session.progress.currentIndex] !== skill
  )
    conflict('This section is not active.');
}

export async function requireExamResults(
  manager: EntityManager,
  parentId?: string | null,
) {
  if (!parentId) return;
  const [parent] = await manager.query(
    'SELECT status FROM test_attempts WHERE id=$1',
    [parentId],
  );
  if (!parent || parent.status === 'IN_PROGRESS')
    conflict('Complete all five sections before viewing results.');
}

export async function fullTestSummary(
  manager: Pick<EntityManager, 'query'>,
  studentId: string,
  period?: { start: Date; end: Date },
) {
  const [summary] = await manager.query(
    `SELECT count(*)::int completed,(array_agg(estimated_cefr ORDER BY submitted_at DESC,id DESC) FILTER(WHERE estimated_cefr IS NOT NULL))[1] AS latest
 FROM test_attempts WHERE student_id=$1 AND component='FULL_TEST' AND status='SUBMITTED' AND purpose='EXAM' ${period ? 'AND submitted_at BETWEEN $2 AND $3' : ''}`,
    period ? [studentId, period.start, period.end] : [studentId],
  );
  return summary;
}

export type ChildAttemptState = {
  id: string;
  component: SkillComponent;
  status: string;
  started_at: Date;
  expires_at: Date | null;
  currentQuestionKey?: string;
  score: number | null;
  maxScore: number | null;
};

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

export class FullTestSessionsRepository {
  static async activeId(
    manager: EntityManager,
    owner: string,
    purpose: AttemptPurpose,
    onlyWhileTesting = false,
  ): Promise<string | undefined> {
    const running = onlyWhileTesting
      ? `AND ((p.progress#>>'{transition,deadline}')::timestamptz>now() OR EXISTS(SELECT FROM test_attempts c WHERE c.full_test_attempt_id=a.id AND c.status='IN_PROGRESS'))`
      : '';
    const [active] = await manager.query(
      `SELECT a.id FROM test_attempts a JOIN attempt_progress p ON p.attempt_id=a.id WHERE a.student_id=$1 AND a.purpose=$2 AND a.component='FULL_TEST' AND a.status='IN_PROGRESS' ${running} LIMIT 1`,
      [owner, purpose],
    );
    return active?.id;
  }
  static children(
    manager: EntityManager,
    id: string,
  ): Promise<ChildAttemptState[]> {
    return manager.query(
      `SELECT a.id,a.component,a.status,a.started_at,a.expires_at,
        CASE WHEN a.purpose='PRACTICE' AND a.status='SUBMITTED' THEN a.score END AS score,
        CASE WHEN a.purpose='PRACTICE' AND a.status='SUBMITTED' THEN a.max_score END AS "maxScore",
        p.progress->>'currentQuestionKey' AS "currentQuestionKey"
       FROM test_attempts a LEFT JOIN attempt_progress p ON p.attempt_id=a.id WHERE a.full_test_attempt_id=$1 ORDER BY a.started_at,a.id`,
      [id],
    );
  }
  static dueSessions(manager: EntityManager, excludedIds: string[]) {
    return manager.query(
      `SELECT a.id,a.student_id FROM test_attempts a JOIN attempt_progress p ON p.attempt_id=a.id
      WHERE a.component='FULL_TEST' AND a.status='IN_PROGRESS' AND NOT(a.id=ANY($1::uuid[])) AND (
        (p.progress->>'practiceExpiresAt')::timestamptz<=now() OR (p.progress#>>'{transition,deadline}')::timestamptz<=now()
        OR EXISTS(SELECT FROM test_attempts c WHERE c.full_test_attempt_id=a.id AND c.status='IN_PROGRESS' AND c.expires_at<=now()))
      ORDER BY a.started_at LIMIT ${EXPIRE_BATCH}`,
      [excludedIds],
    );
  }
  static abandonOpenChildren(manager: EntityManager, sessionId: string) {
    return manager.query(
      "UPDATE test_attempts SET status='ABANDONED',updated_at=clock_timestamp() WHERE full_test_attempt_id=$1 AND status='IN_PROGRESS'",
      [sessionId],
    );
  }
  static insertProgress(
    manager: EntityManager,
    sessionId: string,
    progress: FullTestProgress,
  ) {
    return manager.query(
      'INSERT INTO attempt_progress(attempt_id,progress) VALUES($1,$2)',
      [sessionId, progress],
    );
  }
  static insertSession(
    manager: EntityManager,
    sessionId: string,
    studentId: string,
    purpose: AttemptPurpose,
    snapshotId: string | null,
    locale: string,
    startedAt: Date,
  ) {
    return manager.query(
      `INSERT INTO test_attempts(id,student_id,component,scope,purpose,snapshot_id,feedback_locale,started_at)
        VALUES($1,$2,'FULL_TEST','FULL_SKILL',$3,$4,$5,$6)`,
      [sessionId, studentId, purpose, snapshotId, locale, startedAt],
    );
  }
  static lockCreation(
    manager: EntityManager,
    ownerPurpose: string,
    sessionId: string,
  ) {
    return manager.query(
      'SELECT pg_advisory_xact_lock(hashtext($1)),pg_advisory_xact_lock(hashtext($2))',
      [ownerPurpose, sessionId],
    );
  }
  static lockPublishedSkills(manager: EntityManager, testIds: string[]) {
    return manager.query(
      'SELECT id,published_snapshot_id FROM tests WHERE id=ANY($1::uuid[]) ORDER BY id FOR SHARE',
      [testIds],
    );
  }
  static lockPublishedSet(
    manager: EntityManager,
    setId: string,
    purpose: AttemptPurpose,
  ) {
    return manager.query(
      `SELECT s.id,s.version,s.snapshot FROM tests t JOIN test_snapshots s ON s.id=t.published_snapshot_id
        WHERE t.id=$1 AND t.component='FULL_TEST' AND t.purpose=$2 AND t.status='PUBLISHED' FOR SHARE OF t`,
      [setId, purpose],
    );
  }
  static submittedResult(manager: EntityManager, sessionId: string) {
    return manager.query(
      'SELECT submitted_at AS "submittedAt",result,grading_status AS "gradingStatus" FROM test_attempts WHERE id=$1',
      [sessionId],
    );
  }
  static dashboardSessions(
    manager: EntityManager,
    studentId: string,
    timezone: string,
    days: number | null,
    now: Date,
  ) {
    return manager.query<
      { date: string; status: string; cefr: string | null }[]
    >(
      `SELECT to_char(started_at AT TIME ZONE $2,'YYYY-MM-DD') AS date,status,estimated_cefr AS cefr
         FROM test_attempts WHERE student_id=$1 AND component='FULL_TEST' AND purpose='EXAM'
         AND ($3::int IS NULL OR (started_at AT TIME ZONE $2)::date >= ($4::timestamptz AT TIME ZONE $2)::date-$3::int+1)
         ORDER BY started_at,id`,
      [studentId, timezone, days, now],
    );
  }
  static childResults(manager: EntityManager, id: string) {
    return manager.query<ComponentResult[]>(childrenQuery, [id]);
  }
  static async storeAggregate(
    manager: EntityManager,
    id: string,
    result: ReturnType<typeof fullTestResult>,
    status: string,
  ) {
    return manager.query(
      `WITH updated AS (UPDATE test_attempts SET result=$2,estimated_cefr=$3,score=$4,max_score=$5,
    grading_status=$6,assessment_revision=assessment_revision+1,updated_at=now(),
    completed_at=CASE WHEN $6::grading_status='COMPLETED' AND $7 THEN coalesce(completed_at,now()) ELSE NULL END
    WHERE id=$1 RETURNING student_id,feedback_locale) SELECT * FROM updated`,
      [
        id,
        result,
        result.overallCefr,
        result.total.score,
        result.total.shown ? 200 : null,
        status,
        result.status === 'COMPLETE' ||
          (result.status === 'ASSISTED' && result.total.shown),
      ],
    );
  }
  static queued(manager: EntityManager, excludedIds: string[]) {
    return manager.query(
      `SELECT id FROM test_attempts WHERE component='FULL_TEST'
    AND status='SUBMITTED' AND grading_status='QUEUED' AND NOT(id=ANY($1::uuid[])) ORDER BY updated_at,id LIMIT ${AGGREGATE_BATCH}`,
      [excludedIds],
    );
  }
  static lockQueued(manager: EntityManager, id: string) {
    return manager.query(
      `SELECT result->'coreReference' AS reference FROM test_attempts
          WHERE id=$1 AND grading_status='QUEUED' AND status='SUBMITTED' FOR UPDATE SKIP LOCKED`,
      [id],
    );
  }
}
