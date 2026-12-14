import { MigrationInterface, QueryRunner } from 'typeorm';

// Independent source rows avoid serializing unrelated writes for the same learner.
const sources = [
  'test_attempts', 'tests', 'learning_goals', 'study_plans', 'study_plan_items',
  'learning_insights', 'user_notebook_items', 'vocabulary_review_events',
  'learner_topic_states', 'learner_preferences', 'dictation_attempts',
];

export class DashboardVersions1760000028400 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE dashboard_versions (
        owner_id uuid NOT NULL, source text NOT NULL, revision uuid NOT NULL,
        PRIMARY KEY(owner_id, source)
      );
      CREATE FUNCTION bump_dashboard_version() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE learner uuid;
      BEGIN
        CASE TG_TABLE_NAME
          WHEN 'tests' THEN learner := '00000000-0000-0000-0000-000000000000';
          WHEN 'test_attempts' THEN learner := COALESCE(NEW.student_id, OLD.student_id);
          WHEN 'study_plan_items' THEN
            SELECT user_id INTO learner FROM study_plans WHERE id=COALESCE(NEW.plan_id, OLD.plan_id);
          WHEN 'vocabulary_review_events' THEN
            SELECT user_id INTO learner FROM user_notebook_items WHERE id=COALESCE(NEW.notebook_item_id, OLD.notebook_item_id);
          ELSE learner := COALESCE(NEW.user_id, OLD.user_id);
        END CASE;
        IF learner IS NOT NULL THEN
          INSERT INTO dashboard_versions VALUES(learner,TG_TABLE_NAME,gen_random_uuid())
          ON CONFLICT(owner_id,source) DO UPDATE SET revision=EXCLUDED.revision;
        END IF;
        RETURN NULL;
      END $$;
    `);
    for (const table of sources) {
      await runner.query(`CREATE TRIGGER dashboard_changed AFTER INSERT OR UPDATE OR DELETE
        ON ${table} FOR EACH ROW EXECUTE FUNCTION bump_dashboard_version()`);
    }
  }

  async down(runner: QueryRunner) {
    for (const table of sources) await runner.query(`DROP TRIGGER dashboard_changed ON ${table}`);
    await runner.query('DROP FUNCTION bump_dashboard_version(); DROP TABLE dashboard_versions');
  }
}
