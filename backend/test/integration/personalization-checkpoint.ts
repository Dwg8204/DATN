import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { ExecutionContext } from "@nestjs/common";
import { withPersonalizationDatabase } from "./personalization-fixture";
import { StudyPlansRepository } from "../../src/features/personalization/repositories/study-plans.repository";
import { syncCheckpoints } from "../../src/features/personalization/repositories/checkpoints";
import { ExamAssistanceGuard } from "../../src/features/full-tests/guards/exam-assistance.guard";
import { DictionaryController } from "../../src/features/dictionary/controllers/dictionary.controller";
import { ChatbotController } from "../../src/features/chatbot/chatbot.controller";
import { GUARDS_METADATA } from "@nestjs/common/constants";
import { freezeMeasurement } from "../../src/features/personalization/repositories/cycle-measurement.repository";
import { PlanProgressRepository } from "../../src/features/personalization/repositories/plan-progress.repository";

withPersonalizationDatabase(async (db, user, other) => {
  assert.match(
    (await db.query("SELECT current_database() db"))[0].db,
    /_test$/,
  );
  process.env.PERSONALIZATION_DYNAMIC_ENABLED = "true";
  const [goal] = await db.query(
    `INSERT INTO learning_goals(user_id,target_cefr,target_test_count,duration_days,start_date,timezone)
    VALUES($1,'B2',15,21,current_date-6,'UTC') RETURNING *,start_date::text start_date`,
    [user],
  );
  const decision = {
    version: "cycle-rules-v1",
    decidedAt: new Date().toISOString(),
    basedOnWeek: 0,
    focusSkills: [{ component: "READING", reason: "focus" }],
    focusParts: [
      { component: "READING", part: 3, mode: "STANDARD", reason: "focus" },
    ],
    maintenanceSkills: [],
  };
  const [plan] = await db.query(
    `INSERT INTO study_plans(user_id,goal_id,starts_on,ends_on,source,week_index,decision)
    VALUES($1,$2,current_date-6,current_date,'RULE',1,$3) RETURNING *,starts_on::text starts_on,ends_on::text ends_on`,
    [user, goal.id, decision],
  );
  const ids = [randomUUID(), randomUUID()];
  const snapshots = [];
  for (const id of ids) {
    const snapshot = randomUUID();
    snapshots.push(snapshot);
    await db.query(
      "INSERT INTO tests(id,created_by,title,component,purpose,scope,part_number) VALUES($1,$2,'Checkpoint','READING','PRACTICE','PART',3)",
      [id, user],
    );
    await db.query(
      "INSERT INTO test_snapshots(id,test_id,version,schema_version,snapshot,content_hash) VALUES($1,$2,1,1,'{}',$3)",
      [snapshot, id, "a".repeat(64)],
    );
    await db.query(
      "UPDATE tests SET status='PUBLISHED',published_snapshot_id=$2 WHERE id=$1",
      [id, snapshot],
    );
  }
  await db.query(
    `INSERT INTO test_attempts(student_id,snapshot_id,component,scope,part_number,status,purpose,started_at,submitted_at)
    VALUES($1,$2,'READING','PART',3,'SUBMITTED','PRACTICE',now()-interval '3 days',now()-interval '3 days')`,
    [user, snapshots[0]],
  );
  const repo = new StudyPlansRepository(db);
  for (let i = 0; i < 2; i++)
    await db.transaction((m) => syncCheckpoints(m, repo, plan, plan.ends_on, goal, new Date()));
  const rows = await repo.findItems(user, plan.id);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].test_id, ids[1]);
  assert.equal(rows[0].reason, "CHECKPOINT");
  assert.equal(rows[0].scheduled_on, plan.ends_on);
  const [attempt] = await db.query(
    `INSERT INTO test_attempts(student_id,snapshot_id,component,scope,part_number,purpose)
    VALUES($1,$2,'READING','PART',3,'PRACTICE') RETURNING id`,
    [user, snapshots[1]],
  );
  const guard = new ExamAssistanceGuard(db);
  const ctx = (id: string) =>
    ({
      switchToHttp: () => ({ getRequest: () => ({ user: { id } }) }),
    }) as unknown as ExecutionContext;
  for (const controller of [ChatbotController, DictionaryController]) {
    assert.ok(
      Reflect.getMetadata(GUARDS_METADATA, controller).includes(
        ExamAssistanceGuard,
      ),
    );
    await assert.rejects(
      () => guard.canActivate(ctx(user)),
      (e) => (e as { statusCode: number }).statusCode === 403,
    );
  }
  assert.equal(await guard.canActivate(ctx(other)), true);
  process.env.PERSONALIZATION_DYNAMIC_ENABLED = "false";
  assert.equal(await guard.canActivate(ctx(user)), true);
  process.env.PERSONALIZATION_DYNAMIC_ENABLED = "true";
  await db.query(
    "UPDATE test_attempts SET status='SUBMITTED',submitted_at=now()+interval '2 days' WHERE id=$1",
    [attempt.id],
  );
  const [at] = await db.query("SELECT now()+interval '2 days' AS time");
  await new PlanProgressRepository(repo).syncPlan(
    db.manager,
    goal,
    plan,
    at.time,
  );
  assert.equal((await repo.findItems(user, plan.id))[0].done_count, 1);
  assert.equal(await guard.canActivate(ctx(user)), true);
  const result = {
    method: "OBJECTIVE",
    items: [
      {
        key: "p3:q1",
        partNumber: 3,
        outcome: "CORRECT",
        score: 1,
        maxScore: 1,
      },
    ],
    parts: [{ partNumber: 3, score: 1, maxScore: 1 }],
  };
  await db.query("UPDATE test_attempts SET result=$2 WHERE id=$1", [
    attempt.id,
    result,
  ]);
  const [after] = await db.query("SELECT now()+interval '3 days' time");
  await freezeMeasurement(db.manager, goal, plan, after.time);
  const [frozen] = await db.query(
    "SELECT measurement FROM study_plans WHERE id=$1",
    [plan.id],
  );
  assert.equal(frozen.measurement.parts[0].sources.CHECKPOINT, 1);
  const [next] = await db.query(
    `INSERT INTO study_plans(user_id,goal_id,starts_on,ends_on,source,week_index,decision)
    VALUES($1,$2,current_date+1,current_date+7,'RULE',2,$3) RETURNING *,starts_on::text starts_on,ends_on::text ends_on`,
    [user, goal.id, decision],
  );
  await db.transaction((m) => syncCheckpoints(m, repo, next, next.starts_on, goal, new Date()));
  const reused = await repo.findItems(user, next.id);
  assert.equal(reused.length, 1);
  assert.equal(reused[0].test_id, ids[0]);
  assert.equal(
    (
      await db.query(
        "SELECT 1 FROM retrieval_gaps WHERE user_id=$1 AND part_number=3 AND feature='PLAN'",
        [user],
      )
    ).length,
    1,
  );
  await freezeMeasurement(
    db.manager,
    goal,
    next,
    new Date(after.time.getTime() + 7 * 86400000),
  );
  const [nextFrozen] = await db.query(
    "SELECT measurement FROM study_plans WHERE id=$1",
    [next.id],
  );
  assert.equal(nextFrozen.measurement.parts[0].carriedFromWeek, 1);
  console.log(
    "PASS oldest paper reused with admin gap; makeup scored once in original week",
  );
  console.log(
    "PASS new Part, idempotent day 7 rows, backend chatbot/dictionary 403, user isolation, flag off, day 2 makeup",
  );
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
