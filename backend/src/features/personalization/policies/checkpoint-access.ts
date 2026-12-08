import { EntityManager } from "typeorm";
import {
  cyclePolicy,
  dynamicEnabled,
} from "../../../config/personalization-dynamic";

export async function activeCheckpoint(
  manager: EntityManager,
  userId: string,
  attemptId?: string,
) {
  if (!dynamicEnabled()) return false;
  const rows = await manager.query(
    `SELECT 1 FROM test_attempts a
    JOIN test_snapshots s ON s.id=a.snapshot_id
    JOIN study_plan_items i ON i.test_id=s.test_id AND i.reason='CHECKPOINT' AND i.completed_at IS NULL
    JOIN study_plans p ON p.id=i.plan_id AND p.user_id=a.student_id
    JOIN learning_goals g ON g.id=p.goal_id
    WHERE a.student_id=$1 AND a.status='IN_PROGRESS' AND a.scope='PART' AND a.purpose='PRACTICE'
      AND p.progress_finalized_at IS NULL AND a.full_test_attempt_id IS NULL AND a.part_number=i.part_number AND ($2::uuid IS NULL OR a.id=$2)
      AND (now() AT TIME ZONE g.timezone)::date BETWEEN i.scheduled_on AND p.ends_on+$3::int
      -- Lượt bỏ dở không khóa trợ giúp quá thời lượng tối đa của mini-test.
      AND a.started_at > now() - make_interval(mins => $4::int)
    LIMIT 1`,
    [
      userId,
      attemptId ?? null,
      cyclePolicy.checkpoint.makeupThroughNextWeekDay,
      cyclePolicy.checkpoint.durationMinutes.max,
    ],
  );
  return rows.length > 0;
}
