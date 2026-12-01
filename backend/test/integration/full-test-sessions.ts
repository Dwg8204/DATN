import { hasRunningExam } from '../../src/features/full-tests/repositories/running-exam';
import { FullTestResultsService } from '../../src/features/full-tests/services/full-test-results.service';
import { RedisCacheService } from '../../src/common/cache/redis-cache.service';
import { ConfigService } from '@nestjs/config';
import { SpeakingGradingRepository } from '../../src/features/test-attempts/repositories/speaking-grading.repository';
import { aggregateQueued } from '../../src/features/full-tests/workers/aggregate-results';
import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { createDataSourceOptions } from '../../src/database/data-source-options';
import { seedSampleTests } from '../../src/database/seeds/seed-sample-tests';
import { AdminFullTestsService } from '../../src/features/full-tests/admin-full-tests.service';
import { DEFAULT_ORDER } from '../../src/features/full-tests/full-test.policy';
import { FullTestSessionsService } from '../../src/features/full-tests/services/full-test-sessions.service';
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
    let learningUpdates=0;
    const personalization={afterLearning:async(owner:string)=>{
      const [sealed]=await db.query("SELECT count(*)::int AS count FROM test_attempts WHERE student_id=$1 AND full_test_attempt_id IS NOT NULL AND status='SUBMITTED'",[owner]);
      assert.ok(sealed.count>0); learningUpdates++;
    }};
    const sessions = new FullTestSessionsService(repo, exams,personalization as import('../../src/features/personalization/services/personalization-progress.service').PersonalizationProgressService),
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
    assert.ok(first.progress.transition);
    assert.equal(await hasRunningExam(db.manager,id), true);
    assert.equal(learningUpdates,0);
    const resumedExam = await sessions.create({...dto, sessionId: randomUUID()}, actor);
    assert.equal('resumed' in resumedExam && resumedExam.resumed, true);
    await assert.rejects(sessions.read(adminId, sid));
    await assert.rejects(sessions.start(id, sid, 'READING', 0));
    const [a, b] = await Promise.all([
      sessions.start(id, sid, 'GRAMMAR_VOCAB', 0),
      sessions.start(id, sid, 'GRAMMAR_VOCAB', 0),
    ]);
    assert.equal(a.attemptId, b.attemptId);
    await assert.rejects(exams.start(dto.testIds.GRAMMAR_VOCAB, a.attemptId, actor));
    assert.equal((await sessions.read(id, sid)).children[0].id, a.attemptId);
    const firstSection = (await exams.get(a.attemptId,actor)).fullTest;
    assert.ok(firstSection);
    assert.equal(firstSection.sessionId,sid);
    assert.equal(firstSection.position,1);
    assert.equal(firstSection.isFinal,false);
    assert.deepEqual(firstSection.completed,[]);
    const receipts = await Promise.all([
      exams.submit(a.attemptId, actor, { expectedRevision: 0 }),
      exams.submit(a.attemptId, actor, { expectedRevision: 0 }),
    ]);
    assert.ok(receipts.every((r) => r.result === null));
    await assert.rejects(exams.details(a.attemptId, 1, actor));
    await assert.rejects(exams.result(a.attemptId, actor));
    const summary = new FullTestResultsService(db,new RedisCacheService(new ConfigService()));
    await assert.rejects(summary.read(sid,id), {code:'FULL_TEST_RESULT_LOCKED'});
    await assert.rejects(summary.read(sid,adminId), {code:'FULL_TEST_NOT_FOUND'});
    const transition = await sessions.read(id, sid);
    assert.equal(transition.progress.currentIndex, 1);
    assert.equal((await repo.dashboardAttempts(id)).some(row => row.component === 'GRAMMAR_VOCAB'), false);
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
    const reference = {mean:30,sd:5,n:45,computedAt:new Date().toISOString(),source:'APTIMATE' as const};
    const parentResult = async () => (await db.query('SELECT result,grading_status FROM test_attempts WHERE id=$1',[sid]))[0];
    await aggregateQueued(db,reference);
    assert.equal((await parentResult()).result.overallCefr,null);
    await db.query(`UPDATE test_attempts SET score=35,max_score=50,
      grading_status=CASE WHEN component='WRITING' THEN 'PROCESSING'::grading_status ELSE 'COMPLETED' END,
      result=jsonb_build_object('method',CASE WHEN component IN ('WRITING','SPEAKING') THEN 'AI' ELSE 'OBJECTIVE' END,
        'scorePolicy','aptis-productive-scale-v1','items',jsonb_build_array(jsonb_build_object('outcome','ASSESSED','assessment','{}'::jsonb)))
      WHERE full_test_attempt_id=$1`,[sid]);
    await aggregateQueued(db,reference);
    assert.equal((await parentResult()).result.status,'WAITING_AI');
    await db.query("UPDATE test_attempts SET grading_status='FAILED' WHERE full_test_attempt_id=$1 AND component='WRITING'",[sid]);
    await aggregateQueued(db,reference);
    assert.equal((await parentResult()).grading_status,'PARTIAL_FAILED');
    await db.query("UPDATE test_attempts SET grading_status='COMPLETED',assessment_revision=assessment_revision+1 WHERE full_test_attempt_id=$1 AND component='WRITING'",[sid]);
    await aggregateQueued(db,reference);
    assert.equal((await parentResult()).result.total.score,140);
    assert.ok((await parentResult()).result.overallCefr);
    await db.query("UPDATE test_attempts SET assessment_revision=assessment_revision+1 WHERE full_test_attempt_id=$1 AND component='WRITING'",[sid]);
    await aggregateQueued(db,reference);
    assert.equal((await db.query("SELECT count(*)::int n FROM notifications WHERE dedupe_key=$1",['full-test:'+sid]))[0].n,1);
    const speaker=finished.children.find(c => c.component==='SPEAKING')!.id;
    await db.query("UPDATE test_attempts SET grading_status='FAILED',result=jsonb_set(result,'{method}',to_jsonb('PENDING_AI'::text)) WHERE id=$1",[speaker]);
    await db.query("INSERT INTO speaking_grading_jobs(attempt_id,status,failures) VALUES($1,'FAILED',3)",[speaker]);
    const jobs=new SpeakingGradingRepository(db);
    await jobs.consent(speaker,id,'speaking-ai-v1',true);
    await assert.rejects(jobs.retryFullTest(speaker,adminId,'speaking-ai-v1'));
    await jobs.retryFullTest(speaker,id,'speaking-ai-v1');
    await assert.rejects(jobs.retryFullTest(speaker,id,'speaking-ai-v1'));
    assert.equal((await summary.read(sid,id)).result.status,'WAITING_AI');
    const next = await sessions.create({ ...dto, sessionId: randomUUID() }, actor);
    const opened = await sessions.start(id, next.sessionId, 'GRAMMAR_VOCAB', 0);
    const ended = await sessions.finish(id, next.sessionId, opened.session.revision);
    assert.equal(ended.status, 'ABANDONED');
    assert.equal(ended.children[0].status, 'SUBMITTED');
    await exams.result(opened.attemptId, actor);
    assert.ok(ended.progress.endedAt);
    assert.equal(await hasRunningExam(db.manager,id), false);
    assert.equal((await summary.read(ended.sessionId,id)).result.overallCefr,null);
    assert.equal((await db.query("SELECT submitted_at FROM test_attempts WHERE id=$1",[ended.sessionId]))[0].submitted_at,null);
    const finalSession = await sessions.create({...dto,sessionId:randomUUID()},actor);
    let sectionState = finalSession;
    for (const skill of finalSession.progress.order) {
      const child = await sessions.start(id,finalSession.sessionId,skill,sectionState.revision);
      if (skill === finalSession.progress.order[finalSession.progress.order.length - 1]) {
        const finalMetadata = (await exams.get(child.attemptId, actor)).fullTest;
        assert.ok(finalMetadata);
        assert.equal(finalMetadata.isFinal, true);
        assert.equal(finalMetadata.position, 5);
        assert.deepEqual(finalMetadata.completed, finalSession.progress.order.slice(0, 4));
        const result = await sessions.finish(id,finalSession.sessionId,child.session.revision);
        assert.equal(result.status,'SUBMITTED');
        const [times] = await db.query(`SELECT submitted_at = (SELECT max(submitted_at) FROM test_attempts
          WHERE full_test_attempt_id=$1) AS matched FROM test_attempts WHERE id=$1`,[finalSession.sessionId]);
        assert.equal(times.matched,true);
      } else {
        await exams.submit(child.attemptId,actor,{expectedRevision:0});
        sectionState = await sessions.read(id,finalSession.sessionId);
      }
    }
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
    await catalog.changeStatus(draft.id, adminId, draft.version, 'publish');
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
      await db.query(`UPDATE attempt_progress SET progress=jsonb_set(progress,'{transition,deadline}',to_jsonb((now()-interval '1 second')::text)) WHERE attempt_id=$1`,[pinned.sessionId]);
      await sessions.expireDue();
      assert.equal((await sessions.read(id,pinned.sessionId)).children[0].component,firstPin.component);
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
    await assert.rejects(practice.abandon(reading.attemptId,actor));
    const practiceMetadata = (await practice.get(reading.attemptId, actor)).fullTest;
    assert.ok(practiceMetadata);
    assert.equal(practiceMetadata.purpose, 'PRACTICE');
    assert.equal(practiceMetadata.position, p.progress.order.indexOf('READING') + 1);
    await practice.start({ attemptId: randomUUID(), testId: practiceIds.READING }, actor);
    await practice.complete(reading.attemptId, { answers: {}, revealedKeys: [] }, actor);
    const resumed = await sessions.read(id, p.sessionId);
    const writing = await sessions.start(id,p.sessionId,'WRITING',resumed.revision);
    await practice.complete(writing.attemptId,{answers:{},revealedKeys:[]},actor);
    await db.query("UPDATE test_attempts SET grading_status='PROCESSING' WHERE id=$1",[writing.attemptId]);
    const afterWriting=await sessions.read(id,p.sessionId);
    const speaking = await sessions.start(id, p.sessionId, 'SPEAKING', afterWriting.revision);
    assert.equal(speaking.session.children.length, 3);
    await db.query(
      `UPDATE attempt_progress SET progress=jsonb_set(progress,'{practiceExpiresAt}',to_jsonb((now()-interval '1 minute')::text)) WHERE attempt_id=$1`,
      [p.sessionId],
    );
    assert.equal(await sessions.active(id, 'PRACTICE'), null);
    const expired = await sessions.read(id, p.sessionId);
    for(const skill of ['SPEAKING','LISTENING'] as const) await assert.rejects(sessions.start(id,p.sessionId,skill,expired.revision),{code:'FULL_TEST_CONFLICT'});
    assert.ok(learningUpdates>0);
    assert.equal(expired.children.find((c) => c.component === 'READING')?.status, 'SUBMITTED');
    assert.equal(expired.children.find((c) => c.component === 'SPEAKING')?.status, 'ABANDONED');
    for (const component of Object.keys(dto.testIds)) {
      const standalone = await exams.start(dto.testIds[component],randomUUID(),actor);
      assert.equal((await exams.get(standalone.attemptId,actor)).fullTest,null);
      await exams.submit(standalone.attemptId, actor, {expectedRevision:0});
      assert.equal((await exams.result(standalone.attemptId,actor)).fullTest,null);
      const independent = await practice.start({testId:practiceIds[component],attemptId:randomUUID()},actor);
      assert.equal((await practice.get(independent.attemptId,actor)).fullTest,null);
      await practice.complete(independent.attemptId,{answers:{},revealedKeys:[]},actor);
      assert.equal((await practice.result(independent.attemptId,actor)).fullTest,null);
    }
    console.log('Five standalone skills passed in exam and practice mode.');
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
