import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCycleMeasurement1760000028300 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      ALTER TABLE study_plans
        ADD COLUMN measurement jsonb CHECK (measurement IS NULL OR jsonb_typeof(measurement) = 'object'),
        ADD COLUMN decision jsonb CHECK (decision IS NULL OR jsonb_typeof(decision) = 'object')
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query('ALTER TABLE study_plans DROP COLUMN decision, DROP COLUMN measurement');
  }
}
