import { EntityManager } from "typeorm";
import { dynamicEnabled } from "../../../config/personalization-dynamic";
import { REGULAR_TEST_SQL } from "../../ai-shared/placement";
import { addDays } from "../policies/calendar";
import {
  checkpointParts,
  CheckpointPaper,
  readCycleDecision,
  selectCheckpointPaper,
} from "../policies/checkpoint-selection";
import { measuredSkillTestParts } from "./cycle-measurement.repository";
import { LearningGoalRow, StudyPlanRow } from "../types/personalization.type";
import { StudyPlansRepository } from "./study-plans.repository";

export async function syncCheckpoints(
  manager: EntityManager,
  repo: StudyPlansRepository,
  plan: StudyPlanRow,
  today: string,
  goal: LearningGoalRow,
  asOf: Date,
) {
  if (
    !dynamicEnabled() ||
    !plan.decision ||
    addDays(plan.starts_on, 6) !== plan.ends_on ||
    today > plan.ends_on
  )
    return;
  const [locked] = await manager.query(
    "SELECT decision,progress_finalized_at FROM study_plans WHERE id=$1 FOR UPDATE",
    [plan.id],
  );
  if (!locked?.decision || locked.progress_finalized_at) return;
  const decision = readCycleDecision(locked.decision);
  const items = await repo.findItems(plan.user_id, plan.id, manager);
  const measured = items.some(i=>i.reason==='SKILL_TEST')
    ? await measuredSkillTestParts(manager,goal,plan,asOf) : new Set<string>();
  const checkpoints = items.filter((i) => i.reason === "CHECKPOINT");
  for (const i of checkpoints) {
    if (!i.completed_at && measured.has(i.component + ":" + i.part_number))
      await manager.query(
        `DELETE FROM study_plan_items i WHERE id=$1 AND done_count=0 AND NOT EXISTS(
        SELECT 1 FROM test_attempts a JOIN test_snapshots s ON s.id=a.snapshot_id WHERE a.student_id=$2 AND s.test_id=i.test_id AND a.status='IN_PROGRESS')`,
        [i.id, plan.user_id],
      );
  }
  let order =
    Math.max(
      -1,
      ...items
        .filter((i) => i.scheduled_on === plan.ends_on)
        .map((i) => i.sort_order),
    ) + 1;
  for (const target of checkpointParts(decision, plan.week_index, measured)) {
    if (
      checkpoints.some(
        (i) =>
          i.component === target.component && i.part_number === target.part,
      )
    )
      continue;
    const papers = await manager.query<CheckpointPaper[]>(
      `SELECT t.id,
      (SELECT max(a.submitted_at) FROM test_attempts a JOIN test_snapshots s ON s.id=a.snapshot_id
        WHERE a.student_id=$1 AND a.status='SUBMITTED' AND s.test_id=t.id) AS "lastSubmitted"
      FROM tests t JOIN test_snapshots pin ON pin.id=t.published_snapshot_id WHERE t.component=$2 AND t.part_number=$3
      AND t.purpose='PRACTICE' AND t.scope='PART' AND t.status='PUBLISHED' AND t.archived_at IS NULL AND pin.schema_version=1
      AND ${REGULAR_TEST_SQL} AND NOT EXISTS(SELECT 1 FROM study_plan_items i WHERE i.plan_id=$4 AND i.test_id=t.id)
      AND NOT EXISTS(SELECT 1 FROM study_plan_items i JOIN tests ft ON ft.id=i.test_id JOIN test_snapshots fs ON fs.id=ft.published_snapshot_id
        JOIN study_plans p ON p.id=i.plan_id CROSS JOIN LATERAL jsonb_array_elements(fs.snapshot->'components') child
        WHERE p.user_id=$1 AND ft.component='FULL_TEST' AND child->>'testId'=t.id::text)`,
      [plan.user_id, target.component, target.part, plan.id],
    );
    const selected = selectCheckpointPaper(papers);
    if (!selected || selected.reused)
      await recordPlanGap(manager,plan,target.component,target.part);
    if (selected)
      await repo.insertItems(
        plan.user_id,
        plan,
        [
          {
            activityType: "TEST",
            reason: "CHECKPOINT",
            scheduledOn: plan.ends_on,
            sortOrder: order++,
            component: target.component,
            partNumber: target.part,
            testId: selected.id,
            targetCount: 1,
          },
        ],
        manager,
      );
  }
}

export async function recordPlanGap(manager: EntityManager, plan: StudyPlanRow, component: string, part: number | null) {
  await manager.query(`INSERT INTO retrieval_gaps(user_id,feature,component,part_number,tier)
    SELECT $1,'PLAN',$2,$3,3 WHERE NOT EXISTS(SELECT 1 FROM retrieval_gaps WHERE user_id=$1 AND feature='PLAN'
    AND component=$2 AND part_number IS NOT DISTINCT FROM $3 AND created_at>=(SELECT created_at FROM study_plans WHERE id=$4))`,
    [plan.user_id,component,part,plan.id]);
}
