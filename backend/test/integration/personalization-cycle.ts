import { syncBaseline } from "../../src/features/personalization/repositories/cycle-measurement.repository";
import { readAbilityProfile } from "../../src/features/ai-shared/ability-profile.repository";
import { placementTests } from "../../src/features/ai-shared/placement";
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { withPersonalizationDatabase } from "./personalization-fixture";
import {
  CycleAttempt,
  readMeasurement,
} from "../../src/features/personalization/policies/cycle-measurement";
import { ObjectiveGraderService } from "../../src/features/test-attempts/assessments/objective-grader.service";
import {
  Answers,
  AssessableItem,
} from "../../src/features/test-attempts/types/attempt.type";
import { LearningGoalsRepository } from "../../src/features/personalization/repositories/learning-goals.repository";
import { StudyPlansRepository } from "../../src/features/personalization/repositories/study-plans.repository";
import { PlanProgressRepository } from "../../src/features/personalization/repositories/plan-progress.repository";

withPersonalizationDatabase(async (db, user, other) => {
  assert.equal(
    (await db.query("SELECT current_database() AS db"))[0].db,
    new URL(process.env.TEST_DATABASE_URL!).pathname.slice(1),
  );
  process.env.PERSONALIZATION_DYNAMIC_ENABLED = "true";
  const goal = await new LearningGoalsRepository(db).create(
    user,
    {
      targetCefr: "B2",
      targetTests: 10,
      durationDays: 14,
      startDate: "2026-12-01",
      timezone: "Asia/Bangkok",
    },
    db.manager,
  );
  const [plan] = await db.query(
    "INSERT INTO study_plans(user_id,goal_id,starts_on,ends_on,source,week_index) VALUES($1,$2,'2026-12-01','2026-12-07','RULE',1) RETURNING id",
    [user, goal.id],
  );
  const grader = new ObjectiveGraderService();
  const items: AssessableItem[] = [],
    answers: Answers = {};
  for (const [index, count] of [5, 10, 7, 7].entries())
    for (let i = 0; i < count; i++) {
      const key = "p" + (index + 1) + ":q" + i;
      items.push({
        key,
        partNumber: index + 1,
        kind: "CHOICE",
        correctOptionId: "a",
        points: 1,
      });
      answers[key] = { kind: "CHOICE", optionId: i % 2 ? "a" : "b" };
    }
  const full = grader.grade(items, answers, "READING");
  async function submitWeek(first: string, retry: string) {
    for (const p of full.parts) {
      const result = grader.grade(
        items.filter((i) => i.partNumber === p.partNumber),
        answers,
        "READING",
      );
      const test = randomUUID(),
        snapshot = randomUUID();
      await db.query(
        "INSERT INTO tests(id,created_by,title,component,purpose,scope,part_number) VALUES($1,$2,'Cycle','READING','PRACTICE','PART',$3)",
        [test, user, p.partNumber],
      );
      await db.query(
        "INSERT INTO test_snapshots(id,test_id,version,schema_version,snapshot,content_hash) VALUES($1,$2,1,1,'{}',$3)",
        [snapshot, test, "a".repeat(64)],
      );
      const submit = (day: string, r: CycleAttempt["result"]) =>
        db.query(
          `INSERT INTO test_attempts(student_id,snapshot_id,component,scope,part_number,status,purpose,started_at,submitted_at,score,max_score,result)
      VALUES($1,$2,'READING','PART',$3,'SUBMITTED','PRACTICE',$4,$4,$5,$6,$7)`,
          [user, snapshot, p.partNumber, day, result.score, result.maxScore, r],
        );
      await submit(first, result);
      await submit(retry, {
        ...result,
        assistance: { revealedKeys: result.items.map((i) => i.key) },
      });
    }
  }
  await submitWeek("2026-12-02T01:00Z", "2026-12-03T01:00Z");
  const progress = new PlanProgressRepository(new StudyPlansRepository(db));
  await db.transaction((m) =>
    progress.syncGoal(m, goal, new Date("2026-12-08T02:00Z")),
  );
  const [legacy] = await db.query(
    "SELECT measurement,progress_finalized_at FROM study_plans WHERE id=$1",
    [plan.id],
  );
  assert.equal(legacy.measurement, null);
  assert.ok(legacy.progress_finalized_at);
  const [next] = await db.query(
    "INSERT INTO study_plans(user_id,goal_id,starts_on,ends_on,source,week_index) VALUES($1,$2,'2026-12-08','2026-12-14','RULE',2) RETURNING *,starts_on::text starts_on",
    [user, goal.id],
  );
  const migrated = await syncBaseline(
    db.manager,
    goal,
    [next],
    new Date("2026-12-09T00:00Z"),
    next,
  );
  assert.equal(migrated?.source, "HISTORY");
  assert.equal(
    migrated?.skills.find((s) => s.component === "READING")?.score50,
    (50 * full.score!) / full.maxScore!,
  );
  const updatedGoal = await new LearningGoalsRepository(db).findById(
    user,
    goal.id,
  );
  await submitWeek("2026-12-09T01:00Z", "2026-12-10T01:00Z");
  const sync = () =>
    db.transaction((m) =>
      progress.syncGoal(m, updatedGoal!, new Date("2026-12-17T01:00Z")),
    );
  const get = async () =>
    readMeasurement(
      (
        await db.query("SELECT measurement FROM study_plans WHERE id=$1", [
          next.id,
        ])
      )[0].measurement,
    );
  await sync();
  const frozen = await get();
  assert.equal(
    frozen.skills.find((s) => s.component === "READING")!.score50,
    (50 * full.score!) / full.maxScore!,
  );
  assert.equal(
    frozen.parts.reduce((n, p) => n + p.items, 0),
    items.length,
  );
  await readAbilityProfile(db.manager, user, new Date("2026-12-10T00:00Z"));
  await placementTests(db.manager);
  await db.query("UPDATE test_attempts SET result='{}' WHERE student_id=$1", [
    user,
  ]);
  await sync();
  assert.deepEqual(await get(), frozen);
  const otherGoal = await new LearningGoalsRepository(db).create(
    other,
    {
      targetCefr: "B2",
      targetTests: 10,
      durationDays: 14,
      startDate: "2026-12-01",
      timezone: "Asia/Bangkok",
    },
    db.manager,
  );
  const [otherPlan] = await db.query(
    "INSERT INTO study_plans(user_id,goal_id,starts_on,ends_on,source,week_index) VALUES($1,$2,'2026-12-01','2026-12-07','RULE',1) RETURNING *,starts_on::text starts_on",
    [other, otherGoal.id],
  );
  for (const skill of [
    "READING",
    "GRAMMAR_VOCAB",
    "LISTENING",
    "WRITING",
    "SPEAKING",
  ] as const) {
    const test = randomUUID(),
      snapshot = randomUUID(),
      family = randomUUID();
    const part = skill === "WRITING" ? 3 : skill === "SPEAKING" ? 2 : null;
    const scope = part ? "PART" : "FULL_SKILL";
    if (part)
      await db.query(
        "INSERT INTO tests(created_by,title,component,purpose,scope,is_placement,placement_family_id) VALUES($1,'Placement parent',$2,'EXAM','FULL_SKILL',true,$3)",
        [other, skill, family],
      );
    await db.query(
      "INSERT INTO tests(id,created_by,title,component,purpose,scope,part_number,is_placement,placement_family_id) VALUES($1,$2,'Placement',$3,'PRACTICE',$4,$5,$6,$7)",
      [test, other, skill, scope, part, !part, family],
    );
    await db.query(
      "INSERT INTO test_snapshots(id,test_id,version,schema_version,snapshot,content_hash) VALUES($1,$2,1,1,'{}',$3)",
      [snapshot, test, "b".repeat(64)],
    );
    await db.query(
      "UPDATE tests SET status='PUBLISHED',published_snapshot_id=$2 WHERE id=$1",
      [test, snapshot],
    );
    const sample = grader.grade(
      items.filter((i) =>
        part
          ? i.partNumber === part
          : skill !== "GRAMMAR_VOCAB" || i.partNumber <= 2,
      ),
      answers,
      skill === "READING" ? "READING" : undefined,
    );
    const taskRatings = [
      {
        partNumber: part,
        taskRating: 3,
        hasLanguage: true,
        ratingDescriptorLevel: "B1.1",
      },
    ];
    if (skill === "GRAMMAR_VOCAB")
      sample.assistance = { revealedKeys: [sample.items[0].key] };
    const result = part
      ? {
          ...sample,
          method: "AI",
          [skill.toLowerCase()]: {
            version: "fixture",
            metadata: { gradingRelease: "fixture" },
            taskRatings,
          },
        }
      : sample;
    await db.query(
      `INSERT INTO test_attempts(student_id,snapshot_id,component,scope,part_number,status,purpose,started_at,submitted_at,score,max_score,result)
      VALUES($1,$2,$3,$4,$5,'SUBMITTED','PRACTICE','2026-12-02','2026-12-02',$6,$7,$8)`,
      [
        other,
        snapshot,
        skill,
        scope,
        part,
        sample.score,
        sample.maxScore,
        result,
      ],
    );
  }
  const selected = await placementTests(db.manager);
  assert.equal(selected.length, 5);
  assert.equal(selected.find((p) => p.skill === "SPEAKING")?.partNumber, 2);
  assert.equal(selected.find((p) => p.skill === "WRITING")?.partNumber, 3);
  const placement = await syncBaseline(
    db.manager,
    otherGoal,
    [otherPlan],
    new Date("2026-12-03"),
    otherPlan,
  );
  assert.equal(placement?.source, "PLACEMENT");
  assert.equal(
    placement?.parts.find(
      (p) => p.component === "GRAMMAR_VOCAB" && p.part === 1,
    )?.items,
    4,
  );
  assert.equal(
    placement?.skills.filter((s) => s.status === "PARTIAL").length,
    2,
  );
  console.log(
    "PASS five-skill placement; partial productive baseline; historical baseline",
  );
  console.log(
    "PASS Reading from Parts = full grade; REUSED excluded; finalized measurement survives reassessment",
  );
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
