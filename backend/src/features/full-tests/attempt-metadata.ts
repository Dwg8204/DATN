import { EntityManager } from 'typeorm';
import {
  AttemptPurpose,
  SkillComponent,
} from '../test-attempts/types/attempt.type';

interface ParentSession {
  sessionId: string;
  purpose: AttemptPurpose;
  status: 'IN_PROGRESS' | 'SUBMITTED' | 'ABANDONED';
  order: SkillComponent[];
  completed: SkillComponent[];
}

export async function attemptMetadata(
  manager: EntityManager,
  parentId: string,
  component: SkillComponent,
) {
  const [session] = await manager.query<ParentSession[]>(
    `
    SELECT a.id AS "sessionId", a.purpose, a.status, p.progress->'order' AS "order",
      ARRAY(SELECT c.component FROM test_attempts c WHERE c.full_test_attempt_id=a.id
        AND c.status='SUBMITTED' ORDER BY c.submitted_at,c.id)::text[] AS completed
    FROM test_attempts a JOIN attempt_progress p ON p.attempt_id=a.id WHERE a.id=$1`,
    [parentId],
  );
  const position = session.order.indexOf(component) + 1;
  const isFinal = session.order.every(
    (skill) => skill === component || session.completed.includes(skill),
  );
  return { ...session, position, isFinal };
}
