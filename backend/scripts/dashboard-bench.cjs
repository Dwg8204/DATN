// Run from backend using node -r ts-node/register/transpile-only scripts/dashboard-bench.cjs
require('dotenv').config({ quiet: true });
const { randomUUID } = require('node:crypto');
const { Test } = require('@nestjs/testing');
const { DataSource } = require('typeorm');
// Optional comparison against the pre-upgrade source, without changing the checkout.
// Compile only the affected baseline files in memory with the project's ts-node settings.
if (process.argv.includes('--baseline')) {
  const { execFileSync } = require('node:child_process');
  const ts = require('ts-node').create({transpileOnly:true});
  const original = require.extensions['.ts'];
  const sources = new Map([
    'common/cache/redis-cache.service.ts',
    'features/test-attempts/services/student-dashboard.service.ts',
    'features/test-attempts/repositories/test-attempts.repository.ts',
    'features/personalization/services/reports.service.ts',
    'features/personalization/controllers/personalization-overview.controller.ts',
    'features/personalization/policies/calendar.ts',
  ].map(file=>[require.resolve('../src/'+file),execFileSync('git',['show','beace93:backend/src/'+file],{encoding:'utf8'})]));
  require.extensions['.ts'] = (mod,path) => sources.has(path)
    ? mod._compile(ts.compile(sources.get(path),path),path) : original(mod,path);
}
const { AppModule } = require('../src/app.module');
const { RedisCacheService } = require('../src/common/cache/redis-cache.service');
const { StudentDashboardService } = require('../src/features/test-attempts/services/student-dashboard.service');
const { PersonalizationOverviewController } = require('../src/features/personalization/controllers/personalization-overview.controller');

async function main() {
  for (const url of [process.env.DATABASE_URL, process.env.REDIS_URL]) {
    if (!['localhost','127.0.0.1'].includes(new URL(url).hostname)) throw Error('Local only');
  }
  const app = await Test.createTestingModule({imports:[AppModule]}).compile();
  // No app.init(): workers must stay off.
  const db = app.get(DataSource), cache = app.get(RedisCacheService);
  try {
    const [actor] = await db.query(`SELECT a.student_id id, count(*) attempts,
      exists(select 1 from learning_goals g where g.user_id=a.student_id and status='ACTIVE') active
      FROM test_attempts a JOIN users u ON u.id=a.student_id JOIN roles r ON u.role_id=r.id
      WHERE r.code='STUDENT' GROUP BY a.student_id ORDER BY active desc, count(*) desc,a.student_id limit 1`);
    console.log({attempts:actor.attempts,active:actor.active});
    actor.role='STUDENT';
    const dash=app.get(StudentDashboardService), overview=app.get(PersonalizationOverviewController);
    cache.onModuleInit();
    if (!cache.client) throw Error('Enable Redis');
    await new Promise((resolve,reject)=>cache.client.once('ready',resolve).once('error',reject));
    let queries=0;
    if (process.argv.includes('--check')) {
      const assert = require('node:assert/strict');
      const { dashboardState } = require('../src/features/ai-shared/dashboard-state');
      const runner = db.createQueryRunner();
      // The check shares one pg connection. Serialize parallel service queries
      // here only. The performance benchmark uses the normal connection pool.
      const sql = runner.query.bind(runner);
      let queue = Promise.resolve();
      runner.query = (...args) => {
        const result = queue.then(() => sql(...args));
        queue = result.then(() => undefined, () => undefined);
        return result;
      };
      const release = runner.release.bind(runner);
      const original = db.createQueryRunner;
      const prefix = 'check:' + randomUUID();
      const configGet = cache.config.get.bind(cache.config);
      cache.config.get = (key,...args) => key === 'REDIS_KEY_PREFIX' ? prefix : configGet(key,...args);
      const initial = await dashboardState(db, actor.id);
      await runner.startTransaction();
      // Bind all repositories to this rollback-only connection, including nested transactions.
      db.createQueryRunner = () => runner;
      runner.release = async () => {};
      try {
        const before = await dashboardState(db,actor.id);
        if (!actor.active) {
          await overview.goals.create(actor.id, {targetCefr:'B2',targetTests:12,durationDays:30});
          await overview.plans.sync(actor);
        }
        const first = await overview.overview(actor);
        assert.ok(first.goal && first.plan);
        assert.deepEqual(await overview.overview(actor), JSON.parse(JSON.stringify(first)));
        const {revision,learningRevision} = await dashboardState(db,actor.id);
        if (!actor.active) assert.notEqual(before.learningRevision,learningRevision);
        assert.equal((await dashboardState(db,actor.id,false)).revision,revision);
        await runner.query('UPDATE test_attempts SET updated_at=now() WHERE id=(SELECT id FROM test_attempts WHERE student_id=$1 LIMIT 1)',[actor.id]);
        const updated = await dashboardState(db,actor.id);
        assert.notEqual(updated.revision, revision);
        // A separate transaction ID for the goal update, even in this rollback-only run.
        await runner.query('SAVEPOINT goal_change');
        await runner.query('UPDATE learning_goals SET updated_at=now() WHERE id=$1',[first.goal.id]);
        const changed = await dashboardState(db,actor.id);
        assert.notEqual(changed.learningRevision,updated.learningRevision);
        assert.equal(changed.revision,updated.revision);
        await runner.query('ROLLBACK TO SAVEPOINT goal_change');
        assert.deepEqual(await dashboardState(db,actor.id), updated);
        const refreshed = await overview.overview(actor,'1');
        assert.equal(refreshed.goal.id,first.goal.id);
        console.log('Active goal, plan, Redis round trip, revision and forced refresh OK');
      } finally {
        db.createQueryRunner = original;
        await runner.rollbackTransaction();
        await release();
      }
      assert.deepEqual(await dashboardState(db,actor.id), initial);
      console.log("Rollback verified");
      return;
    }
    const original=db.createQueryRunner.bind(db);
    db.createQueryRunner=(...args)=>{
      const runner=original(...args), query=runner.query.bind(runner);
      runner.query=(...a)=>{queries++;return query(...a)};
      return runner;
    };
    const prefix='bench:'+randomUUID();
    const get=cache.config.get.bind(cache.config);
    let round;
    cache.config.get=(k,...args)=>k==='REDIS_KEY_PREFIX'?prefix+':'+round:get(k,...args);
    const results={cold:[],warm:[]};
    for(round=-2;round<20;round++){
      for (const mode of ['cold','warm']) {
        queries=0;
        const start=performance.now();
        const measure=async p=>{const v=await p;if(!v)throw Error('Empty');return performance.now()-start};
        const [dashboard,personalization]=await Promise.all([measure(dash.get(actor,{skill:'all',part:'all',range:'all'})),measure(overview.overview(actor))]);
        if(round>=0) results[mode].push({dashboard,personalization,both:performance.now()-start,queries});
      }
    }
    for(const [mode,rows] of Object.entries(results)){
      console.log(mode,'p50 / p95');
      for(const k of Object.keys(rows[0])){
        const sorted=rows.map(row=>row[k]).sort((a,b)=>a-b);
        console.log(k,sorted[9].toFixed(2),sorted[18].toFixed(2));
      }
    }
  } finally { cache.onModuleDestroy(); await db.destroy(); }
}
main().catch(e=>{console.error(e.message,e.stack.split('\n').slice(1,4));process.exitCode=1});
