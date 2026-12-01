import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { AddFullTestSessions1760000028100 } from '../../src/database/migrations/1760000028100-AddFullTestSessions';
import { AddFullTestComponent1760000028000 } from '../../src/database/migrations/1760000028000-AddFullTestComponent';
import { readCoreReference } from '../../src/features/full-tests/core-reference';
import { RedisCacheService } from '../../src/common/cache/redis-cache.service';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { createDataSourceOptions } from '../../src/database/data-source-options';
import { TestAttemptsRepository } from '../../src/features/test-attempts/repositories/test-attempts.repository';
import { DEFAULT_ORDER } from '../../src/features/full-tests/full-test.policy';
import { StudentDashboardService } from '../../src/features/test-attempts/services/student-dashboard.service';
import { StudentDashboardQueryDto } from '../../src/features/test-attempts/dto/student-dashboard-query.dto';
import { ChatbotContext } from '../../src/features/chatbot/chatbot.context';
import { AdminDashboardRepository } from '../../src/features/admin-dashboard/repositories/admin-dashboard.repository';
import { dashboardRange } from '../../src/features/admin-dashboard/helpers/dashboard-period.helper';
import { SnapshotService } from '../../src/features/personalization/services/snapshot.service';
import { readAbilityProfile } from '../../src/features/ai-shared/ability-profile.repository';
import { AuthUser } from '../../src/features/auth/types/auth-user.type';

async function main() {
  const url = process.env.TEST_DATABASE_URL;
  assert.ok(url && new URL(url).pathname.endsWith('_test'), 'Dedicated *_test database required');
  const db = new DataSource(createDataSourceOptions({ ...process.env, DATABASE_URL: url }));
  await db.initialize();
  const runner = db.createQueryRunner();
  await runner.connect();
  await runner.startTransaction();
  try {
    const query = runner.query.bind(runner);
    const data = { query, manager: runner.manager } as unknown as DataSource;
    const repo = new TestAttemptsRepository(data);
    const admin = new AdminDashboardRepository(data);
    const chat = new ChatbotContext(data, undefined!, undefined!);
    const dashboard = new StudentDashboardService(repo);
    const snapshot = new SnapshotService(data,undefined!,undefined!,undefined!,undefined!);
    const student = randomUUID(), testId = randomUUID(), snap = randomUUID(), parent = randomUUID(), practice = randomUUID();
    const actor = { id: student } as AuthUser;
    const role = randomUUID();
    await query("INSERT INTO roles(id,code,name) VALUES($1,'STUDENT','Student') ON CONFLICT(code) DO NOTHING",[role]);
    await query(`INSERT INTO users(id,email,password_hash,first_name,last_name,role_id)
      SELECT $1,$2,'test','Full','Test',id FROM roles WHERE code='STUDENT'`,[student,student+'@example.test']);
    async function makeTest(id: string, component: string, sid: string, purpose = 'EXAM') {
      await query("INSERT INTO tests(id,created_by,title,component,scope,purpose) VALUES($1,$2,'fixture',$3,'FULL_SKILL',$4)",[id,student,component,purpose]);
      await query("INSERT INTO test_snapshots(id,test_id,version,schema_version,snapshot,content_hash) VALUES($1,$2,1,1,'{}','fixture')",[sid,id]);
      await query("UPDATE tests SET published_snapshot_id=$2,status='PUBLISHED' WHERE id=$1",[id,sid]);
    }
    await makeTest(testId,'READING',snap);
    async function attempt(id: string, skill: string, purpose: string, sid: string|null, owner: string|null, status='SUBMITTED') {
      await query(`INSERT INTO test_attempts(id,student_id,snapshot_id,component,scope,purpose,full_test_attempt_id,status,
        submitted_at,result,score,max_score) VALUES($1,$2,$3,$4,'FULL_SKILL',$5,$6,$7,
        CASE WHEN $7::attempt_status='SUBMITTED' THEN now() END,$8,1,50)`,
        [id,student,sid,skill,purpose,owner,status,JSON.stringify({method:skill==='FULL_TEST'?'FULL_TEST_AGGREGATE':'OBJECTIVE',parts:[],items:[],counts:{correct:1,incorrect:0,skipped:0}})]);
    }
    const solo=randomUUID();
    await attempt(solo,'READING','EXAM',snap,null);
    assert.equal((await repo.history({studentId:student,page:1,pageSize:20,sort:'desc',purpose:'EXAM'})).total,1);
    // Preserve a preexisting standalone row while reverting both migrations. End
    // the savepoint by rollback: ADD VALUE needs its own commit before M2 can run.
    const original = await query('SELECT id,snapshot_id,student_id,score,result FROM test_attempts WHERE id=$1',[solo]);
    await query('SAVEPOINT old_schema');
    await new AddFullTestSessions1760000028100().down(runner);
    await new AddFullTestComponent1760000028000().down(runner);
    assert.deepEqual(await query('SELECT id,snapshot_id,student_id,score,result FROM test_attempts WHERE id=$1',[solo]),original);
    await query('ROLLBACK TO SAVEPOINT old_schema');
    const fullTest=randomUUID(), fullSnap=randomUUID();
    await makeTest(fullTest,'FULL_TEST',fullSnap);
    await attempt(parent,'FULL_TEST','EXAM',fullSnap,null);
    await attempt(practice,'FULL_TEST','PRACTICE',null,null,'IN_PROGRESS');
    const childIds: string[] = [];
    for (const [index,skill] of DEFAULT_ORDER.entries()) {
      const id=randomUUID(); childIds.push(id);
      const skillSnap=skill==='READING'?snap:randomUUID();
      if (skill!=='READING') await makeTest(randomUUID(),skill,skillSnap);
      await attempt(id,skill,'EXAM',skillSnap,parent);
      if(index<2) {
        const practiceSnap=randomUUID();
        await makeTest(randomUUID(),skill,practiceSnap,'PRACTICE');
        await attempt(randomUUID(),skill,'PRACTICE',practiceSnap,practice);
      }
    }
    async function rejected(sql: string,args: unknown[]) {
      await query('SAVEPOINT invalid_operation');
      await assert.rejects(query(sql,args));
      await query('ROLLBACK TO SAVEPOINT invalid_operation');
    }
    await rejected('UPDATE test_attempts SET full_test_attempt_id=$1 WHERE id=$2',[solo,childIds[0]]);
    await rejected('UPDATE test_attempts SET full_test_attempt_id=$1 WHERE id=$2',[practice,childIds[3]]);
    const other = randomUUID();
    await query(`INSERT INTO users(id,email,password_hash,first_name,last_name,role_id)
      SELECT $1,$2,'test','Other','Test',role_id FROM users WHERE id=$3`,[other,other+'@example.test',student]);
    await rejected('UPDATE test_attempts SET student_id=$1 WHERE id=$2',[other,childIds[1]]);
    await assert.rejects(new AddFullTestSessions1760000028100().down(runner),/FULL_TEST_ROLLBACK_IN_USE/);
    await query("INSERT INTO skill_comments(skill,author_id,content) VALUES('full-test',$1,'fixture')",[student]);
    const reference = await readCoreReference(data,new RedisCacheService(new ConfigService()));
    assert.equal(reference.n,1);
    assert.equal(reference.mean,1);
    await rejected('UPDATE test_attempts SET full_test_attempt_id=$1 WHERE id=$2',[parent,solo]);
    await rejected("UPDATE test_attempts SET component='READING' WHERE id=$1",[parent]);
    await query('UPDATE test_attempts SET assessment_revision=assessment_revision+1 WHERE id=$1',[childIds[0]]);
    assert.equal((await query('SELECT grading_status FROM test_attempts WHERE id=$1',[parent]))[0].grading_status,'QUEUED');
    for (const table of ['learner_error_jobs','topic_evidence_jobs'])
      assert.equal((await query(`SELECT count(*)::int n FROM ${table} WHERE attempt_id IN ($1,$2)`,[parent,practice]))[0].n,0);
    for (const table of ['question_embedding_jobs','topic_tagging_jobs'])
      assert.equal((await query(`SELECT count(*)::int n FROM ${table} WHERE test_id=$1`,[fullTest]))[0].n,0);
    assert.equal((await query('SELECT count(*)::int n FROM topic_snapshot_questions WHERE snapshot_id=$1',[fullSnap]))[0].n,0);
    const used = await query(`SELECT table_name FROM information_schema.columns
      WHERE table_schema=current_schema() AND udt_name='skill_component' AND column_name='component'
      AND table_name NOT IN ('tests','test_attempts','topic_question_catalog')`);
    for (const {table_name} of used) {
      assert.match(table_name,/^[a-z_]+$/);
      assert.equal((await query(`SELECT count(*)::int n FROM "${table_name}" WHERE component='FULL_TEST'`))[0].n,0);
    }
    const range=dashboardRange('week'), now=new Date();
    const metrics=async()=>({
      activity:await admin.testActivity(range), learners:await admin.totals(range),
      stats:await chat.stats(actor), dashboard:await dashboard.get(actor,new StudentDashboardQueryDto()),
      snapshot:await snapshot.build(actor,null,{kind:'COMMENT'},now,runner.manager,await readAbilityProfile(runner.manager,student,now)),
      history:await repo.history({studentId:student,page:1,pageSize:20,sort:'desc',purpose:'EXAM'}), states:await repo.states(student,[testId]),
    });
    const withParents=await metrics();
    assert.equal(withParents.history.total,2);
    const history=(skill:'READING'|'FULL_TEST'|undefined,purpose:'EXAM'|'PRACTICE',includeChildren='true')=>repo.history({studentId:student,page:1,pageSize:20,sort:'desc',component:skill,purpose,includeChildren:includeChildren==='true'});
    assert.equal((await history(undefined,'PRACTICE')).total,1);
    assert.equal((await history('FULL_TEST','EXAM')).rows.map(r=>r.children as unknown[][])[0].length,5);
    assert.equal((await history('FULL_TEST','PRACTICE')).rows.map(r=>r.children as unknown[][])[0].length,2);
    assert.equal((await history('READING','EXAM')).total,2);
    assert.equal((await history('READING','PRACTICE')).total,1);
    assert.equal((await history('READING','EXAM','false')).total,1);
    assert.equal(withParents.states[0].attemptId,solo);
    assert.equal((await repo.dashboardAttempts(student)).length,6);
    await query('SAVEPOINT without_parents');
    await query('UPDATE test_attempts SET full_test_attempt_id=NULL WHERE full_test_attempt_id IN ($1,$2)',[parent,practice]);
    await query('DELETE FROM test_attempts WHERE id IN ($1,$2)',[parent,practice]);
    const withoutParents=await metrics();
    assert.deepEqual(withParents.learners,withoutParents.learners);
    assert.deepEqual(withParents.activity.filter(r=>r.component!=='FULL_TEST'),withoutParents.activity);
    assert.equal(withParents.stats.fullTests.completed,1);
    assert.deepEqual(withParents.stats.groups,withoutParents.stats.groups);
    assert.deepEqual(withParents.snapshot.band,withoutParents.snapshot.band);
    assert.equal(withParents.dashboard.fullTests.completed,1);
    // The queued parent has no aggregate scores yet. Once detached, the same
    // submitted children are standalone exams worth 1/50 in each skill.
    assert.deepEqual(withParents.dashboard.skillScores, Object.fromEntries(DEFAULT_ORDER.map(skill => [skill, null])));
    assert.deepEqual(withoutParents.dashboard.skillScores, Object.fromEntries(DEFAULT_ORDER.map(skill => [skill, 1])));
    assert.deepEqual(JSON.parse(JSON.stringify(withParents.dashboard,(k,v)=>['generatedAt','fullTests','skillScores'].includes(k)?undefined:v)),
      JSON.parse(JSON.stringify(withoutParents.dashboard,(k,v)=>['generatedAt','fullTests','skillScores'].includes(k)?undefined:v)));
    await query('ROLLBACK TO SAVEPOINT without_parents');
    console.log('Full Test fixture passed: preset, custom, 5 exam and 2 practice children, parent constraints, queues and legacy read services.');
  } finally { await runner.rollbackTransaction(); await runner.release(); await db.destroy(); }
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
