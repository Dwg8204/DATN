import "reflect-metadata";
import { applyCyclePaperChoices } from "../../src/features/personalization/repositories/cycle-paper-choice";
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { withPersonalizationDatabase } from "./personalization-fixture";
import { PlanService } from "../../src/features/personalization/services/plan.service";
import { PlanCandidatesService } from "../../src/features/personalization/services/plan-candidates.service";
import { ReportJobsService } from "../../src/features/personalization/services/report-jobs.service";
import { StudyPlansRepository } from "../../src/features/personalization/repositories/study-plans.repository";
import { PlanProgressRepository } from "../../src/features/personalization/repositories/plan-progress.repository";
import { measureCycle } from "../../src/features/personalization/policies/cycle-measurement";

withPersonalizationDatabase(async (db, user) => {
  assert.match(
    (await db.query("SELECT current_database() name"))[0].name,
    /_test$/,
  );
  process.env.PERSONALIZATION_DYNAMIC_ENABLED = "true";
  const now = new Date();
  const estimate = measureCycle([], {
    week: 0,
    start: now,
    end: now,
    measuredAt: now,
  });
  const reading = estimate.skills.find((s) => s.component === "READING")!;
  Object.assign(reading, { score50: 24, cefr: "A2", status: "FULL" });
  for (let n = 1; n <= 4; n++)
    estimate.parts.push({
      component: "READING",
      part: n,
      ratio: n === 4 ? 0.2 : 0.7,
      earned: 2,
      possible: 10,
      items: 10,
      answered: 10,
      weight: 10,
      margin: null,
      sources: { PLACEMENT: 10 },
      carriedFromWeek: null,
      scoringVersion: null,
      hasLanguage: false,
    });
  const [goal] = await db.query(
    `INSERT INTO learning_goals(user_id,target_cefr,target_test_count,duration_days,start_date,timezone,baseline_profile)
    VALUES($1,'B2',56,28,current_date-7,'UTC',$2) RETURNING *,start_date::text start_date`,
    [user, JSON.stringify({ estimate: { ...estimate, source: "PLACEMENT" } })],
  );
  const [old] = await db.query(
    `INSERT INTO study_plans(user_id,goal_id,starts_on,ends_on,source,week_index,measurement,progress_finalized_at)
    VALUES($1,$2,current_date-7,current_date-1,'RULE',1,$3,now()) RETURNING id`,
    [user, goal.id, JSON.stringify({ ...estimate, week: 1 })],
  );
  for (let i = 0; i < 13; i++) {
    const id = randomUUID(),
      pin = randomUUID(),
      full = i === 0;
    await db.query(
      `INSERT INTO tests(id,created_by,title,component,purpose,scope,part_number)
      VALUES($1,$2,'Đọc','READING','PRACTICE',$3,$4)`,
      [id, user, full ? "FULL_SKILL" : "PART", full ? null : 4],
    );
    await db.query(
      "INSERT INTO test_snapshots(id,test_id,version,schema_version,snapshot,content_hash) VALUES($1,$2,1,1,'{}',$3)",
      [pin, id, "a".repeat(64)],
    );
    await db.query(
      "UPDATE tests SET status='PUBLISHED',published_snapshot_id=$2 WHERE id=$1",
      [id, pin],
    );
  }
  const plans = new StudyPlansRepository(db),
    progress = new PlanProgressRepository(plans),
    candidates = new PlanCandidatesService();
  let instant = now;
  const clock = { now: () => instant },
    snapshot = {
      build: async () => ({
        goal: {
          durationDays: 7,
          requiredPace: 2,
          completed: 0,
          targetTests: 56,
        },
        mistakes: { references: [] },
        weak: { parts: [], topics: [] },
        vocab: { activeCount: 0 },
        band: { bySkill: [] },
      }),
    };
  const unused = undefined as never;
  const reports = new ReportJobsService(
    db,
    unused,
    unused,
    unused,
    snapshot as never,
    candidates,
    plans,
    progress,
    clock as never,
    unused,
  );
  const service = new PlanService(
    db,
    unused,
    plans,
    progress,
    snapshot as never,
    candidates,
    clock as never,
    unused,
    reports,
  );
  const open = () =>
    db.transaction((m) =>
      service.ensureLocked(m, { id: user, role: "STUDENT" } as never, goal),
    );
  const first = await open(),
    second = await open();
  assert.deepEqual(
    first.plan.items.map((i) => i.id),
    second.plan.items.map((i) => i.id),
  );
  const [week] = await db.query(
    "SELECT decision,starts_on+3 AS day4 FROM study_plans WHERE id=$1",
    [first.plan.id],
  );
  assert.equal(week.decision.basedOnWeek, 1);
  assert.equal(week.decision.focusParts[0].part, 4);
  const day4 = await db.query(
    "SELECT i.reason FROM study_plan_items i JOIN study_plans p ON p.id=i.plan_id WHERE p.id=$1 AND i.scheduled_on=p.starts_on+3",
    [first.plan.id],
  );
  assert.deepEqual(day4, [{ reason: "SKILL_TEST" }]);
  assert.ok(first.plan.items.some((i) => i.reason === "CHECKPOINT"));
  assert.equal(
    (
      await db.query("SELECT decision FROM study_plans WHERE id=$1", [old.id])
    )[0].decision,
    null,
  );
  const currentPlan = await plans.findWeek(user, goal.id, 2);
  assert.ok(currentPlan?.decision);
  const focusItem = first.plan.items.find((i) => i.reason === "FOCUS_PART")!;
  const [spare] = await db.query(
    `SELECT t.id FROM tests t WHERE t.component='READING' AND t.scope='PART' AND NOT EXISTS
    (SELECT 1 FROM study_plan_items i WHERE i.plan_id=$1 AND i.test_id=t.id) LIMIT 1`,
    [currentPlan.id],
  );
  assert.ok(spare);
  const suggestion = {
    activityType: "TEST" as const,
    testId: spare.id,
    component: "READING" as const,
    partNumber: 4,
    scheduledOn: focusItem.scheduledOn,
    sortOrder: 0,
    targetCount: 1,
  };
  await db.transaction((m) =>
    applyCyclePaperChoices(
      m,
      currentPlan,
      currentPlan.decision!,
      [
        {
          ...suggestion,
          scheduledOn: first.plan.items.find((i) => i.reason === "SKILL_TEST")!
            .scheduledOn,
        },
        suggestion,
      ],
      first.today,
    ),
  );
  const changed = await plans.findItems(user, currentPlan.id);
  assert.equal(changed.find((i) => i.id === focusItem.id)?.test_id, spare.id);
  assert.equal(
    changed.find((i) => i.reason === "SKILL_TEST")?.test_id,
    first.plan.items.find((i) => i.reason === "SKILL_TEST")!.testId,
  );
  console.log(
    "PASS: AI can replace an unused paper inside the rule-selected Part; the fixed day is preserved.",
  );
  instant = new Date(now.getTime() + 3 * 86400000);
  const fixed = first.plan.items.find((i) => i.reason === "SKILL_TEST")!;
  const result = {
    method: "OBJECTIVE",
    items: [
      {
        key: "p4:q1",
        partNumber: 4,
        outcome: "CORRECT",
        score: 1,
        maxScore: 1,
      },
    ],
    parts: [{ partNumber: 4, score: 1, maxScore: 1 }],
  };
  await db.query(
    `INSERT INTO test_attempts(student_id,snapshot_id,component,scope,purpose,status,started_at,submitted_at,result)
    SELECT $1,published_snapshot_id,'READING','FULL_SKILL','PRACTICE','SUBMITTED',$3::timestamptz-interval '1 minute',$3,$4 FROM tests WHERE id=$2`,
    [user, fixed.testId, instant, JSON.stringify(result)],
  );
  const afterFull = await open();
  assert.ok(
    !afterFull.plan.items.some(
      (i) =>
        i.reason === "CHECKPOINT" &&
        i.component === "READING" &&
        i.partNumber === 4,
    ),
  );
  console.log(
    "PASS: submitting the scheduled skill test removed the measured Part from day 7.",
  );
  console.log(
    "PASS: rule decision persisted on next week, day 4 exclusive, day 7 checkpoint, idempotent second sync.",
  );
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
