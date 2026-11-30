import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { createDataSourceOptions } from '../../src/database/data-source-options';
import { seedSampleTests } from '../../src/database/seeds/seed-sample-tests';
import { AdminFullTestsService } from '../../src/features/full-tests/admin-full-tests.service';
import { DEFAULT_ORDER } from '../../src/features/full-tests/full-test.policy';
import { FullTestSessions } from '../../src/features/full-tests/sessions.service';
import { TestAttemptsRepository } from '../../src/features/test-attempts/repositories/test-attempts.repository';
import { TestAttemptsService } from '../../src/features/test-attempts/services/test-attempts.service';
import { PracticeAttemptsService } from '../../src/features/test-attempts/services/practice-attempts.service';
import { AssessmentPaperFactory } from '../../src/features/test-attempts/assessments/assessment-paper.factory';
import { ObjectiveGraderService } from '../../src/features/test-attempts/assessments/objective-grader.service';
import { AuthUser } from '../../src/features/auth/types/auth-user.type';

async function main() {
  const url = process.env.TEST_DATABASE_URL;
  assert.ok(url && new URL(url).pathname.endsWith('_test'), 'Dedicated test database required');
  const db = await new DataSource(
    createDataSourceOptions({ ...process.env, DATABASE_URL: url }),
  ).initialize();
  try {
    const id = randomUUID(),
      adminId = randomUUID();
    await db.transaction(async (m) => {
      for (const [user, role] of [
        [id, 'STUDENT'],
        [adminId, 'ADMIN'],
      ]) {
        await m.query('INSERT INTO roles(code,name) VALUES($1,$1) ON CONFLICT(code) DO NOTHING', [role]);
        await m.query(
          `INSERT INTO users(id,email,password_hash,first_name,last_name,status,role_id)
          SELECT $1,$2,'fixture','Session','Test','ACTIVE',id FROM roles WHERE code=$3`,
          [user, user + '@example.test', role],
        );
      }
      await seedSampleTests(m, adminId);
    });
    const actor = { id, role: 'STUDENT' } as AuthUser;
    const repo = new TestAttemptsRepository(db),
      papers = new AssessmentPaperFactory(),
      grader = new ObjectiveGraderService();
    const exams = new TestAttemptsService(repo, papers, grader),
      practice = new PracticeAttemptsService(repo, papers, grader);
    const sessions = new FullTestSessions(repo, exams),
      catalog = new AdminFullTestsService(db);
    const selections = async (purpose: 'EXAM' | 'PRACTICE') =>
      Object.fromEntries((await catalog.candidates(purpose)).map((c) => [c.component, c.testId]));
    const dto = {
      sessionId: randomUUID(),
      purpose: 'EXAM' as const,
      source: 'MANUAL' as const,
      testIds: await selections('EXAM'),
    };
    const [first, other] = await Promise.all([
      sessions.create(dto, actor),
      sessions.create({ ...dto, sessionId: randomUUID() }, actor),
    ]);
    const sid = first.sessionId;
    assert.equal(other.sessionId, sid);
    assert.equal(first.children.length, 0);
    await assert.rejects(sessions.read(adminId, sid));
    await assert.rejects(sessions.start(id, sid, 'READING', 0));
    const [a, b] = await Promise.all([
      sessions.start(id, sid, 'GRAMMAR_VOCAB', 0),
      sessions.start(id, sid, 'GRAMMAR_VOCAB', 0),
    ]);
    assert.equal(a.attemptId, b.attemptId);
    await assert.rejects(exams.start(dto.testIds.GRAMMAR_VOCAB, a.attemptId, actor));
    assert.equal((await sessions.read(id, sid)).children[0].id, a.attemptId);
    const receipts = await Promise.all([
      exams.submit(a.attemptId, actor, { expectedRevision: 0 }),
      exams.submit(a.attemptId, actor, { expectedRevision: 0 }),
    ]);
    assert.ok(receipts.every((r) => r.result === null));
    await assert.rejects(exams.details(a.attemptId, 1, actor));
    await assert.rejects(exams.result(a.attemptId, actor));
    const transition = await sessions.read(id, sid);
    assert.equal(transition.progress.currentIndex, 1);
    assert.equal(
      Date.parse(transition.progress.transition!.deadline) - new Date(receipts[0].submittedAt!).getTime(),
      60000,
    );
    await db.query(
      `UPDATE attempt_progress SET progress=jsonb_set(progress,'{transition,deadline}',to_jsonb((now()-interval '4 hours')::text)) WHERE attempt_id=$1`,
      [sid],
    );
    const finished = await sessions.read(id, sid);
    assert.equal(finished.status, 'SUBMITTED');
    assert.equal(finished.children.filter((c) => c.status === 'SUBMITTED').length, 5);
    assert.ok((await exams.details(a.attemptId, 1, actor)).items.length);
    const next = await sessions.create({ ...dto, sessionId: randomUUID() }, actor);
    const opened = await sessions.start(id, next.sessionId, 'GRAMMAR_VOCAB', 0);
    const ended = await sessions.finish(id, next.sessionId, opened.session.revision);
    assert.equal(ended.status, 'ABANDONED');
    assert.equal(ended.children[0].status, 'SUBMITTED');
    await assert.rejects(exams.result(opened.attemptId, actor));
    const pins = await catalog.candidates('EXAM');
    const ordered = [...DEFAULT_ORDER].reverse().map(skill => pins.find(pin => pin.component === skill)!);
    const draft = await catalog.save(adminId, {
      title: 'Preset fixture',
      purpose: 'EXAM',
      description: '',
      pictureUrl: '',
      components: ordered,
      order: ordered.map((c) => c.component),
    });
    await catalog.transition(draft.id, adminId, draft.version, 'publish');
    const preset = {
      sessionId: randomUUID(),
      source: 'PRESET' as const,
      setTestId: draft.id,
      purpose: 'EXAM' as const,
    };
    await assert.rejects(sessions.create(preset, { ...actor, role: 'ADMIN' }));
    const pinned = await sessions.create(preset, actor);
    assert.deepEqual(
      pinned.progress.order,
      ordered.map((c) => c.component),
    );
    // A denied device check leaves this unopened session without a running section timer.
    assert.equal((await sessions.read(id, pinned.sessionId)).children.length, 0);
    const firstPin = ordered[0];
    await db.query("UPDATE tests SET status='ARCHIVED' WHERE id=$1", [firstPin.testId]);
    try {
      const child = await sessions.start(id, pinned.sessionId, firstPin.component, pinned.revision);
      assert.equal((await repo.find(child.attemptId, id))?.snapshot_id, firstPin.snapshotId);
      await sessions.finish(id, pinned.sessionId, child.session.revision);
      await assert.rejects(sessions.create({ ...preset, sessionId: randomUUID() }, actor), {
        code: 'FULL_TEST_SELECTION_STALE',
      });
    } finally {
      await db.query("UPDATE tests SET status='PUBLISHED' WHERE id=$1", [firstPin.testId]);
    }
    const practiceIds = await selections('PRACTICE');
    const p = await sessions.create(
      { purpose: 'PRACTICE', source: 'RANDOM', sessionId: randomUUID(), testIds: practiceIds },
      actor,
    );
    const reading = await sessions.start(id, p.sessionId, 'READING', 0);
    await practice.start({ attemptId: randomUUID(), testId: practiceIds.READING }, actor);
    await practice.complete(reading.attemptId, { answers: {}, revealedKeys: [] }, actor);
    const resumed = await sessions.read(id, p.sessionId);
    const speaking = await sessions.start(id, p.sessionId, 'SPEAKING', resumed.revision);
    assert.equal(speaking.session.children.length, 2);
    await db.query(
      `UPDATE attempt_progress SET progress=jsonb_set(progress,'{practiceExpiresAt}',to_jsonb((now()-interval '1 minute')::text)) WHERE attempt_id=$1`,
      [p.sessionId],
    );
    assert.equal(await sessions.active(id, 'PRACTICE'), null);
    const expired = await sessions.read(id, p.sessionId);
    assert.equal(expired.children.find((c) => c.component === 'READING')?.status, 'SUBMITTED');
    assert.equal(expired.children.find((c) => c.component === 'SPEAKING')?.status, 'ABANDONED');
    console.log(
      'Session concurrency, retries, pinned attempts, exam transitions, early finish and practice expiry passed.',
    );
  } finally {
    await db.destroy();
  }
}
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
