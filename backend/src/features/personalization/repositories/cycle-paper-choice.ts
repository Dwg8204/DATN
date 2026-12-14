import { EntityManager } from "typeorm";
import { REGULAR_TEST_SQL } from "../../ai-shared/placement";
import { CycleDecision } from "../policies/checkpoint-selection";
import {
  CreatePlanItemInput,
  StudyPlanRow,
} from "../types/personalization.type";

export async function applyCyclePaperChoices(
  manager: EntityManager,
  plan: StudyPlanRow,
  decision: CycleDecision,
  picks: CreatePlanItemInput[],
  today: string,
) {
  const replaced: string[] = [];
  for (const pick of picks) {
    if (
      pick.activityType !== "TEST" ||
      !pick.testId ||
      pick.scheduledOn < today ||
      !decision.focusParts.some(
        (p) => p.component === pick.component && p.part === pick.partNumber,
      )
    )
      continue;
    // Only the paper can change. Keep the rule's day, Part, reason and budget.
    const rows = await manager.query(
      `WITH updated AS (UPDATE study_plan_items item SET test_id=t.id,retrieval=$5::jsonb FROM tests t
          WHERE item.id=(SELECT i.id FROM study_plan_items i
            WHERE i.plan_id=$1 AND i.scheduled_on=$2 AND i.reason='FOCUS_PART' AND NOT(i.id=ANY($6::uuid[]))
            AND i.component=t.component AND i.part_number=t.part_number
            AND NOT EXISTS(SELECT 1 FROM study_plan_items day WHERE day.plan_id=i.plan_id
              AND day.scheduled_on=i.scheduled_on AND (day.done_count>0 OR day.completed_at IS NOT NULL))
            AND NOT EXISTS(SELECT 1 FROM test_attempts a JOIN test_snapshots s ON s.id=a.snapshot_id
              WHERE a.student_id=$4 AND s.test_id=i.test_id AND a.status='IN_PROGRESS')
            ORDER BY i.sort_order,i.id LIMIT 1)
          AND t.id=$3 AND t.scope='PART' AND t.purpose='PRACTICE' AND t.status='PUBLISHED' AND t.archived_at IS NULL
          AND EXISTS(SELECT 1 FROM test_snapshots s WHERE s.id=t.published_snapshot_id AND s.schema_version=1)
          AND ${REGULAR_TEST_SQL}
          AND NOT EXISTS(SELECT 1 FROM test_attempts a JOIN test_snapshots s ON s.id=a.snapshot_id
            WHERE a.student_id=$4 AND s.test_id=t.id AND a.status IN ('IN_PROGRESS','SUBMITTED'))
          AND NOT EXISTS(SELECT 1 FROM study_plan_items i WHERE i.plan_id=$1 AND i.test_id=t.id) RETURNING item.id) SELECT id FROM updated`,
      [
        plan.id,
        pick.scheduledOn,
        pick.testId,
        plan.user_id,
        pick.retrieval ? JSON.stringify(pick.retrieval) : null,
        replaced,
      ],
    );
    if (rows[0]) replaced.push(rows[0].id);
  }
}
