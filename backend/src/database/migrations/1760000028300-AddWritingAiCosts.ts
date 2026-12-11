import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddWritingAiCosts1760000028300 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`CREATE TABLE writing_ai_costs (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      created_at timestamptz NOT NULL DEFAULT now(),
      reserved_usd numeric(16,8) NOT NULL CHECK (reserved_usd >= 0),
      charged_usd numeric(16,8) CHECK (charged_usd >= 0)
    )`);
    await runner.query('CREATE INDEX writing_ai_costs_month ON writing_ai_costs(created_at)');
  }
  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE writing_ai_costs');
  }
}
