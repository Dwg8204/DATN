import { EntityManager } from 'typeorm';
import { AttemptPurpose, SkillComponent } from '../types/attempt.type';
import { examDurationMinutes } from '../policies/exam-time.policy';

interface NewAttempt {
  id: string;
  studentId: string;
  snapshotId: string;
  component: SkillComponent;
  purpose: AttemptPurpose;
  scope: 'FULL_SKILL' | 'PART';
  partNumber: number | null;
  feedbackLocale: string;
  parentId?: string;
  durationMinutes?: number;
  startedAt?: Date;
}

// Exam creates autosave state immediately. Practice persists answers only at completion.
export async function createSkillAttempt(manager: EntityManager, attempt: NewAttempt) {
  const minutes =
    attempt.purpose === 'EXAM' ? (attempt.durationMinutes ?? examDurationMinutes(attempt.component)) : null;
  await manager.query(
    `INSERT INTO test_attempts(id,student_id,snapshot_id,component,scope,part_number,
    expires_at,feedback_locale,purpose,full_test_attempt_id,started_at)
    VALUES($1,$2,$3,$4,$5,$6,COALESCE($11::timestamptz,now()) + ($7::integer * interval '1 minute'),
      $8,$9,$10,COALESCE($11::timestamptz,now()))`,
    [
      attempt.id,
      attempt.studentId,
      attempt.snapshotId,
      attempt.component,
      attempt.scope,
      attempt.partNumber,
      minutes,
      attempt.feedbackLocale,
      attempt.purpose,
      attempt.parentId ?? null,
      attempt.startedAt ?? null,
    ],
  );
  if (attempt.purpose === 'EXAM')
    await manager.query('INSERT INTO attempt_progress(attempt_id) VALUES($1)', [attempt.id]);
}
