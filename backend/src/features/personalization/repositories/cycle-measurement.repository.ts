import { readAbilityProfile } from "../../ai-shared/ability-profile.repository";
import { cyclePolicy } from "../../../config/personalization-dynamic";
import { EntityManager } from "typeorm";
import {
  Baseline,
  CycleAttempt,
  measureCycle,
  readBaseline,
  readMeasurement,
} from "../policies/cycle-measurement";
import { LearningGoalRow, StudyPlanRow } from "../types/personalization.type";
import { addDays } from "../policies/calendar";

async function evidence(
  manager: EntityManager,
  goal: LearningGoalRow,
  start: Date,
  end: Date,
  placementOnly = false,
  weekId?: string,
  skillTestPlanId?: string,
) {
  return manager.query<CycleAttempt[]>(
    `
    SELECT * FROM (SELECT a.component,a.status,a.result,a.id,a.submitted_at AS "submittedAt",
      CASE WHEN item.reason='CHECKPOINT' AND item.plan_id=$8 THEN least(a.submitted_at,$4::timestamptz-interval '1 millisecond') ELSE a.submitted_at END AS "cycleAt",
      CASE WHEN a.full_test_attempt_id IS NOT NULL THEN 'FULL_TEST'
           WHEN t.is_placement OR (t.placement_family_id IS NOT NULL AND EXISTS(SELECT 1 FROM tests parent WHERE parent.is_placement AND parent.placement_family_id=t.placement_family_id AND parent.component=t.component) AND ((t.component='WRITING' AND t.part_number=3) OR (t.component='SPEAKING' AND t.part_number=2))) OR item.reason='PLACEMENT' THEN 'PLACEMENT'
           WHEN item.reason='CHECKPOINT' THEN 'CHECKPOINT'
           WHEN a.scope='FULL_SKILL' THEN 'FULL_SKILL' ELSE 'PRACTICE' END AS source,
      EXISTS(SELECT 1 FROM test_attempts old JOIN test_snapshots os ON os.id=old.snapshot_id
        WHERE old.student_id=a.student_id AND old.status='SUBMITTED' AND os.test_id=s.test_id
        AND (old.submitted_at,old.id)<(a.submitted_at,a.id)) AS reused
    FROM test_attempts a JOIN test_snapshots s ON s.id=a.snapshot_id JOIN tests t ON t.id=s.test_id
    LEFT JOIN LATERAL (SELECT i.reason,p.id AS plan_id FROM study_plan_items i JOIN study_plans p ON p.id=i.plan_id
      WHERE p.goal_id=$2 AND i.test_id=t.id AND i.reason IN ('PLACEMENT','CHECKPOINT')
      AND (a.submitted_at AT TIME ZONE $5)::date BETWEEN CASE WHEN i.reason='CHECKPOINT' THEN i.scheduled_on ELSE p.starts_on END AND p.ends_on + CASE WHEN i.reason='CHECKPOINT' THEN $7::int ELSE 0 END
      ORDER BY p.week_index,i.sort_order,i.id LIMIT 1) item ON true
    WHERE a.student_id=$1 AND a.status='SUBMITTED' AND a.component<>'FULL_TEST'
      AND ($9::uuid IS NULL OR (a.scope='FULL_SKILL' AND EXISTS(SELECT 1 FROM study_plan_items skill_test
        WHERE skill_test.plan_id=$9 AND skill_test.reason='SKILL_TEST' AND skill_test.test_id=s.test_id)))
      AND a.submitted_at >= $3 AND (a.submitted_at < $4 OR (item.reason='CHECKPOINT' AND item.plan_id=$8::uuid))
      AND ($8::uuid IS NULL OR item.reason IS DISTINCT FROM 'CHECKPOINT' OR item.plan_id=$8)
      AND a.submitted_at < $4::timestamptz + ($7::int+1)*interval '1 day') candidates WHERE NOT $6::boolean OR source='PLACEMENT' ORDER BY "submittedAt",id`,
    [
      goal.user_id,
      goal.id,
      start,
      end,
      goal.timezone,
      placementOnly,
      cyclePolicy.checkpoint.makeupThroughNextWeekDay,
      weekId ?? null,
      skillTestPlanId ?? null,
    ],
  );
}
async function midnight(
  manager: EntityManager,
  date: string,
  timezone: string,
): Promise<Date> {
  const [row] = await manager.query(
    "SELECT $1::date::timestamp AT TIME ZONE $2 AS instant",
    [date, timezone],
  );
  return row.instant;
}
export async function measuredSkillTestParts(manager: EntityManager, goal: LearningGoalRow, plan: StudyPlanRow, asOf: Date) {
  const start = await midnight(manager,plan.starts_on,goal.timezone);
  const end = await midnight(manager,addDays(plan.ends_on,1),goal.timezone);
  const rows=await evidence(manager,goal,start,end,false,undefined,plan.id);
  const measurement=measureCycle(rows,{start,end,measuredAt:asOf,week:plan.week_index});
  return new Set(measurement.parts.map(p=>p.component+':'+p.part));
}

export async function hasProductivePlacement(
  manager: EntityManager,
  goal: LearningGoalRow,
) {
  const [row] = await manager.query(
    `SELECT 1 FROM study_plan_items i JOIN study_plans p ON p.id=i.plan_id
     WHERE p.goal_id=$1 AND i.reason='PLACEMENT' AND i.component IN ('WRITING','SPEAKING') LIMIT 1`,
    [goal.id],
  );
  return Boolean(row);
}
export async function syncBaseline(
  manager: EntityManager,
  goal: LearningGoalRow,
  plans: StudyPlanRow[],
  now: Date,
  newPlan?: StudyPlanRow,
): Promise<Baseline | undefined> {
  const profile = goal.baseline_profile;
  if (profile?.estimate) return readBaseline(profile.estimate);
  if (!plans.length) return undefined;
  const start = new Date(0);
  let estimate: Baseline;
  if (
    profile?.estimate === null || newPlan?.week_index === 1 ||
    (await hasProductivePlacement(manager, goal))
  ) {
    const end = new Date(now.getTime() + 1);
    const initial = measureCycle(
      await evidence(manager, goal, start, end, true),
      { start, end, measuredAt: now, week: 0 },
    );
    const complete = initial.skills.every((s) =>
      s.component === "WRITING" || s.component === "SPEAKING"
        ? initial.parts.some(
            (p) =>
              p.component === s.component &&
              p.part === (s.component === "WRITING" ? 3 : 2),
          )
        : s.status === "FULL",
    );
    if (!complete) return undefined;
    estimate = { ...initial, source: "PLACEMENT", ...(profile?.estimate === null && {goalCriterion: "CEFR" as const}) };
  } else {
    // A pre-existing plan adopts measurement at the next plan boundary.
    if (!newPlan || newPlan.week_index <= 1) return undefined;
    const end = await midnight(manager, newPlan.starts_on, goal.timezone);
    if (now < end) return undefined;
    estimate = {
      ...measureCycle(await evidence(manager, goal, start, end), {
        start,
        end,
        measuredAt: now,
        week: newPlan.week_index - 1,
      }),
      source: "HISTORY",
    };
  }
  readBaseline(estimate);
  const original =
    profile ?? (await readAbilityProfile(manager, goal.user_id, now));
  await manager.query(
    `UPDATE learning_goals SET baseline_profile=jsonb_set(COALESCE(baseline_profile,$3::jsonb),'{estimate}',$2::jsonb)
    WHERE id=$1 AND baseline_profile->>'estimate' IS NULL`,
    [goal.id, JSON.stringify(estimate), JSON.stringify(original)],
  );
  return estimate;
}
// Số đo của một tuần, chưa ghi. Dùng khi chốt tuần và khi cần quyết định trước hạn làm bù.
export async function measurePlan(
  manager: EntityManager,
  goal: LearningGoalRow,
  plan: StudyPlanRow,
  now: Date,
  baseline?: Baseline,
) {
  const [prior] = await manager.query(
    "SELECT measurement FROM study_plans WHERE goal_id=$1 AND week_index=$2",
    [goal.id, plan.week_index - 1],
  );
  const start = await midnight(manager, plan.starts_on, goal.timezone);
  const end = await midnight(manager, addDays(plan.ends_on, 1), goal.timezone);
  return measureCycle(
    await evidence(manager, goal, start, end, false, plan.id),
    {
      start,
      end,
      measuredAt: now,
      week: plan.week_index,
      previous: prior?.measurement
        ? readMeasurement(prior.measurement)
        : undefined,
      baseline,
    },
  );
}
export async function freezeMeasurement(
  manager: EntityManager,
  goal: LearningGoalRow,
  plan: StudyPlanRow,
  now: Date,
  baseline?: Baseline,
) {
  const measured = await measurePlan(manager, goal, plan, now, baseline);
  await manager.query(
    "UPDATE study_plans SET measurement=$2::jsonb,progress_finalized_at=$3 WHERE id=$1 AND progress_finalized_at IS NULL",
    [plan.id, JSON.stringify(measured), now],
  );
}
