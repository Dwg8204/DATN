import {strict as assert} from 'node:assert';
import {randomUUID} from 'node:crypto';
import {withPersonalizationDatabase} from './personalization-fixture';
import {GoalsService} from '../../src/features/personalization/services/goals.service';
import {LearningGoalsRepository} from '../../src/features/personalization/repositories/learning-goals.repository';
import {StudyPlansRepository} from '../../src/features/personalization/repositories/study-plans.repository';
import {PlanProgressRepository} from '../../src/features/personalization/repositories/plan-progress.repository';
import {loadCycleProgress} from '../../src/features/personalization/repositories/cycle-progress';
import {measureCycle} from '../../src/features/personalization/policies/cycle-measurement';

withPersonalizationDatabase(async(db,user,oldUser)=>{
  assert.match((await db.query('SELECT current_database() db'))[0].db,/_test$/);
  process.env.PERSONALIZATION_DYNAMIC_ENABLED='true';
  const now=new Date(), later=new Date(now.getTime()+10000);
  const measurement=measureCycle([],{start:now,end:now,week:1,measuredAt:now});
  for(const s of measurement.skills) Object.assign(s,{status:'FULL',score50:41,cefr:s.component==='GRAMMAR_VOCAB'?null:'B2'});
  const baseline={...measurement,week:0,source:'PLACEMENT',skills:measurement.skills.map(s=>({...s,score50:30}))};
  const goals=new LearningGoalsRepository(db);
  const service=new GoalsService(db,goals,{now:()=>later} as never,new PlanProgressRepository(new StudyPlansRepository(db)));
  const insertGoal=async(id:string,profile:unknown)=>(await db.query(`INSERT INTO learning_goals(user_id,target_cefr,target_test_count,duration_days,start_date,timezone,baseline_profile)
    VALUES($1,'B2',1,21,current_date-7,'UTC',$2) RETURNING *,start_date::text AS start_date`,[id,JSON.stringify(profile)]))[0];
  const goal=await insertGoal(user,{estimate:{...baseline,goalCriterion:'CEFR'}}),old=await insertGoal(oldUser,{estimate:baseline});
  const paper=async(component:string)=>{
    const id=randomUUID(),pin=randomUUID();
    await db.query("INSERT INTO tests(id,created_by,title,component,scope,purpose) VALUES($1,$2,'GĐ4',$3,'FULL_SKILL','EXAM')",[id,user,component]);
    await db.query("INSERT INTO test_snapshots(id,test_id,version,schema_version,snapshot,content_hash) VALUES($1,$2,1,1,'{}','fixture')",[pin,id]);
    return pin;
  };
  const pin=await paper('READING');
  for(const id of [user,oldUser]) await db.query(`INSERT INTO test_attempts(student_id,snapshot_id,component,scope,purpose,status,submitted_at)
    VALUES($1,$2,'READING','FULL_SKILL','EXAM','SUBMITTED',now())`,[id,pin]);
  assert.ok((await service.count(db.manager,old,later)).reached_at);
  assert.equal((await service.count(db.manager,goal,later)).reached_at,null);
  console.log('PASS: same submission reaches the old count goal but does not reach the CEFR goal.');
  const [plan]=await db.query(`INSERT INTO study_plans(user_id,goal_id,starts_on,ends_on,source,week_index,measurement,progress_finalized_at)
    VALUES($1,$2,current_date-7,current_date-1,'RULE',1,$3,now()) RETURNING id`,[user,goal.id,JSON.stringify(measurement)]);
  assert.ok((await service.count(db.manager,goal,later)).reached_at);
  const partial={...measurement,skills:measurement.skills.map(s=>s.component==='SPEAKING'?{...s,status:'PARTIAL',score50:null,cefr:null}:s)};
  await db.query('UPDATE study_plans SET measurement=$2 WHERE id=$1',[plan.id,JSON.stringify(partial)]);
  assert.equal((await service.count(db.manager,goal,later)).reached_at,null);
  const fullPin=await paper('FULL_TEST');
  const result={method:'FULL_TEST_AGGREGATE',policyVersion:'fulltest-cefr-v1',status:'COMPLETE',components:measurement.skills.map(s=>({component:s.component,cefr:s.cefr,scaleScore:42}))};
  const [parent]=await db.query(`INSERT INTO test_attempts(student_id,snapshot_id,component,scope,purpose,status,submitted_at,grading_status,result)
    VALUES($1,$2,'FULL_TEST','FULL_SKILL','EXAM','SUBMITTED',now(),'COMPLETED',$3) RETURNING id`,[user,fullPin,JSON.stringify(result)]);
  const progress=await loadCycleProgress(db.manager,goal,later);
  assert.equal(progress?.status,'REACHED'); assert.equal(progress?.fullTests[0].id,parent.id);
  const reading=progress.fullTests[0].components.find(s=>s.component==='READING')!;
  assert.deepEqual(reading.baseline,{delta:12,trend:'TĂNG'});assert.deepEqual(reading.measurement,{delta:1,trend:'GIỮ'});
  result.components.find(s=>s.component==='READING')!.cefr='B1';
  await db.query('UPDATE test_attempts SET result=$2 WHERE id=$1',[parent.id,JSON.stringify(result)]);
  await db.query('UPDATE study_plans SET measurement=$2 WHERE id=$1',[plan.id,JSON.stringify(measurement)]);
  assert.equal((await loadCycleProgress(db.manager,goal,later))?.status,'NOT_REACHED');
  process.env.PERSONALIZATION_DYNAMIC_ENABLED='false';
  assert.equal(await loadCycleProgress(db.manager,goal,later),null);
  assert.ok((await service.count(db.manager,goal,later)).reached_at);
  console.log('PASS: four FULL skills, partial Speaking, Full Test precedence, SEM comparisons and flag-off legacy path.');
}).catch(e=>{console.error(e);process.exitCode=1;});
