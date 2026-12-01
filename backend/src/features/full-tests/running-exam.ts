import { EntityManager } from 'typeorm';

export async function hasRunningExam(manager: EntityManager, studentId: string): Promise<boolean> {
    const [active] = await manager.query(
      `SELECT a.id FROM test_attempts a JOIN attempt_progress p ON p.attempt_id=a.id WHERE a.student_id=$1 AND a.component='FULL_TEST'
      AND a.purpose='EXAM' AND a.status='IN_PROGRESS' AND ((p.progress#>>'{transition,deadline}')::timestamptz>now()
      OR EXISTS(SELECT FROM test_attempts c WHERE c.full_test_attempt_id=a.id AND c.status='IN_PROGRESS')) LIMIT 1`,
      [studentId],
    );
  return Boolean(active);
}
