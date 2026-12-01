import { MigrationInterface, QueryRunner } from 'typeorm';

export class FixFullTestDirtyTrigger1760000028200 implements MigrationInterface {
  private trigger(condition: string) {
    return `CREATE OR REPLACE FUNCTION mark_full_test_dirty() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      UPDATE test_attempts SET grading_status='QUEUED',updated_at=now()
      WHERE id=NEW.full_test_attempt_id AND ${condition};
      RETURN NEW;
    END $$`;
  }
  async up(db: QueryRunner) {
    await db.query(this.trigger("status='SUBMITTED'"));
    await db.query(`UPDATE attempt_progress p SET progress=jsonb_set(p.progress,'{endedAt}',to_jsonb(coalesce(a.submitted_at,a.updated_at)))
      FROM test_attempts a WHERE a.id=p.attempt_id AND a.component='FULL_TEST' AND a.status='ABANDONED' AND NOT p.progress ? 'endedAt'`);
    await db.query(`UPDATE test_attempts SET submitted_at=NULL,grading_status='NOT_STARTED' WHERE component='FULL_TEST' AND status='ABANDONED'`);
    await db.query(`UPDATE attempt_progress p SET progress=jsonb_set(progress,'{transition}',jsonb_build_object('deadline',a.started_at+interval '60 seconds'))
      FROM test_attempts a WHERE a.id=p.attempt_id AND a.component='FULL_TEST' AND a.status='IN_PROGRESS' AND a.purpose='EXAM'
      AND (p.progress->>'transition') IS NULL AND NOT EXISTS(SELECT FROM test_attempts c WHERE c.full_test_attempt_id=a.id)`);
  }
  async down(db: QueryRunner) {
    await db.query(this.trigger("status<>'IN_PROGRESS'"));
  }
}
