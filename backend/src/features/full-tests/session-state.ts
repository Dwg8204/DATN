import { EntityManager } from 'typeorm';
import { ApplicationError } from '../../common/errors/application.error';
import { AttemptPurpose, SkillComponent } from '../test-attempts/types/attempt.type';
import { FullTestProgress } from './full-test.policy';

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

export async function lockSession(manager: EntityManager, id: string, owner: string): Promise<Session> {
  const [progress] = await manager.query(
    `SELECT p.progress,p.revision FROM attempt_progress p JOIN test_attempts a ON a.id=p.attempt_id
    WHERE a.id=$1 AND a.student_id=$2 AND a.component='FULL_TEST' FOR UPDATE OF p`,
    [id, owner],
  );
  if (!progress) throw new ApplicationError('FULL_TEST_NOT_FOUND', 'Full Test session not found.', 404);
  const [parent] = await manager.query(
    'SELECT id,student_id,purpose,status,feedback_locale FROM test_attempts WHERE id=$1 FOR UPDATE',
    [id],
  );
  return { ...parent, ...progress };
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
  const next = session.progress.order.findIndex((component) => !finished.has(component));
  session.progress.currentIndex = next < 0 ? session.progress.order.length : next;
  session.progress.transition = null;
  if (next < 0) session.status = 'SUBMITTED';
  else if (session.purpose === 'EXAM')
    session.progress.transition = {
      after: skill,
      deadline: new Date(submittedAt.getTime() + 60_000).toISOString(),
    };
  await persistSession(manager, session);
}

export function requireOpen(session: Session, skill: SkillComponent, now: Date) {
  if (
    session.status !== 'IN_PROGRESS' ||
    (session.progress.practiceExpiresAt && Date.parse(session.progress.practiceExpiresAt) <= now.getTime())
  )
    conflict('This Full Test session is closed.');
  if (session.purpose === 'EXAM' && session.progress.order[session.progress.currentIndex] !== skill)
    conflict('This section is not active.');
}

export async function requireExamResults(manager: EntityManager, parentId?: string | null) {
  if (!parentId) return;
  const [parent] = await manager.query('SELECT status FROM test_attempts WHERE id=$1', [parentId]);
  if (!parent || parent.status === 'IN_PROGRESS') conflict('Complete all five sections before viewing results.');
}
