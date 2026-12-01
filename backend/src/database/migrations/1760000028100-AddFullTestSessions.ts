import { MigrationInterface, QueryRunner } from 'typeorm';

const producers = [
  ['enqueue_topic_test','tests','INSERT OR UPDATE'],
  ['enqueue_question_embedding','tests','INSERT OR UPDATE OF published_snapshot_id'],
  ['enqueue_topic_evidence','test_attempts','INSERT OR UPDATE'],
  ['enqueue_learner_errors','test_attempts','INSERT OR UPDATE OF status,result,assessment_revision'],
] as const;
async function configureProducers(q: QueryRunner, guard: boolean) {
  for (const [name,table,events] of producers)
    await q.query(`DROP TRIGGER ${name} ON ${table}; CREATE TRIGGER ${name} AFTER ${events} ON ${table}
      FOR EACH ROW ${guard ? "WHEN (NEW.component <> 'FULL_TEST')" : ''} EXECUTE FUNCTION ${name}()`);
}
export class AddFullTestSessions1760000028100 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`ALTER TABLE tests ADD CONSTRAINT tests_full_test_shape_ck CHECK
      (component <> 'FULL_TEST' OR (scope='FULL_SKILL' AND part_number IS NULL AND NOT is_placement));
      ALTER TABLE test_attempts ADD COLUMN full_test_attempt_id uuid, ALTER COLUMN snapshot_id DROP NOT NULL;
      CREATE UNIQUE INDEX test_attempts_owner_purpose_uq ON test_attempts(id,student_id,purpose);
      ALTER TABLE test_attempts ADD CONSTRAINT test_attempts_full_test_parent_fk
        FOREIGN KEY(full_test_attempt_id,student_id,purpose) REFERENCES test_attempts(id,student_id,purpose) ON DELETE CASCADE,
        ADD CONSTRAINT test_attempts_full_test_ck CHECK (
        (component='FULL_TEST' AND full_test_attempt_id IS NULL AND scope='FULL_SKILL' AND expires_at IS NULL)
        OR (component<>'FULL_TEST' AND snapshot_id IS NOT NULL AND (full_test_attempt_id IS NULL OR scope='FULL_SKILL')));
      CREATE UNIQUE INDEX test_attempts_full_test_child_uq ON test_attempts(full_test_attempt_id,component) WHERE full_test_attempt_id IS NOT NULL;
      CREATE UNIQUE INDEX test_attempts_full_test_active_uq ON test_attempts(student_id,purpose) WHERE component='FULL_TEST' AND status='IN_PROGRESS';
      DROP INDEX attempts_active_resume_idx;
      CREATE INDEX attempts_active_resume_idx ON test_attempts(student_id,snapshot_id,started_at DESC)
        WHERE status='IN_PROGRESS' AND purpose='EXAM' AND full_test_attempt_id IS NULL;
      ALTER TABLE skill_comments DROP CONSTRAINT skill_comments_skill_check,
        ADD CONSTRAINT skill_comments_skill_check CHECK(skill IN ('grammar-vocab','writing','reading','listening','speaking','full-test'));
      CREATE FUNCTION validate_full_test_parent() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF NEW.full_test_attempt_id IS NOT NULL AND NOT EXISTS (
          SELECT FROM test_attempts WHERE id=NEW.full_test_attempt_id AND component='FULL_TEST' FOR SHARE
        ) THEN RAISE EXCEPTION 'FULL_TEST_PARENT_REQUIRED' USING ERRCODE='23514'; END IF;
        IF TG_OP='UPDATE' AND OLD.component='FULL_TEST' AND NEW.component<>'FULL_TEST' THEN
          RAISE EXCEPTION 'FULL_TEST_PARENT_IMMUTABLE' USING ERRCODE='23514'; END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER validate_full_test_parent BEFORE INSERT OR UPDATE OF full_test_attempt_id,component ON test_attempts
        FOR EACH ROW EXECUTE FUNCTION validate_full_test_parent();
      CREATE FUNCTION mark_full_test_dirty() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        UPDATE test_attempts SET grading_status='QUEUED',updated_at=now()
        WHERE id=NEW.full_test_attempt_id AND status<>'IN_PROGRESS';
        RETURN NEW;
      END $$;
      CREATE TRIGGER mark_full_test_dirty AFTER UPDATE OF status,grading_status,result,assessment_revision ON test_attempts
        FOR EACH ROW WHEN (NEW.full_test_attempt_id IS NOT NULL AND
        ROW(NEW.status,NEW.grading_status,NEW.result,NEW.assessment_revision) IS DISTINCT FROM
        ROW(OLD.status,OLD.grading_status,OLD.result,OLD.assessment_revision)) EXECUTE FUNCTION mark_full_test_dirty();`);
    await configureProducers(q,true);
  }
  async down(q: QueryRunner) {
    await q.query('LOCK TABLE tests,test_attempts,skill_comments IN ACCESS EXCLUSIVE MODE');
    const [row] = await q.query(`SELECT EXISTS(SELECT FROM test_attempts WHERE component='FULL_TEST')
      OR EXISTS(SELECT FROM tests WHERE component='FULL_TEST') OR EXISTS(SELECT FROM skill_comments WHERE skill='full-test') used`);
    if (row.used) throw new Error('FULL_TEST_ROLLBACK_IN_USE');
    await configureProducers(q,false);
    await q.query(`DROP TRIGGER mark_full_test_dirty ON test_attempts; DROP FUNCTION mark_full_test_dirty();
      DROP TRIGGER validate_full_test_parent ON test_attempts; DROP FUNCTION validate_full_test_parent();
      DROP INDEX attempts_active_resume_idx;
      CREATE INDEX attempts_active_resume_idx ON test_attempts(student_id,snapshot_id,started_at DESC) WHERE status='IN_PROGRESS' AND purpose='EXAM';
      DROP INDEX test_attempts_full_test_active_uq; DROP INDEX test_attempts_full_test_child_uq;
      ALTER TABLE test_attempts DROP CONSTRAINT test_attempts_full_test_parent_fk, DROP CONSTRAINT test_attempts_full_test_ck,
        DROP COLUMN full_test_attempt_id, ALTER COLUMN snapshot_id SET NOT NULL;
      DROP INDEX test_attempts_owner_purpose_uq;
      ALTER TABLE tests DROP CONSTRAINT tests_full_test_shape_ck;
      ALTER TABLE skill_comments DROP CONSTRAINT skill_comments_skill_check,
        ADD CONSTRAINT skill_comments_skill_check CHECK(skill IN ('grammar-vocab','writing','reading','listening','speaking'));`);
  }
}
