import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddFullTestComponent1760000028000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query("ALTER TYPE skill_component ADD VALUE IF NOT EXISTS 'FULL_TEST'");
  }
  async down(q: QueryRunner) {
    const columns = await q.query(`SELECT c.oid::regclass::text relation,quote_ident(a.attname) col
      FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid WHERE a.atttypid='skill_component'::regtype
      AND c.relkind='r' AND NOT a.attisdropped ORDER BY c.oid`);
    for (const {relation,col} of columns) {
      await q.query(`LOCK TABLE ${relation} IN ACCESS EXCLUSIVE MODE`);
      const [row] = await q.query(`SELECT EXISTS(SELECT FROM ${relation} WHERE ${col}='FULL_TEST') used`);
      if (row.used) throw new Error('FULL_TEST_ENUM_ROLLBACK_IN_USE');
    }
    const [view] = await q.query("SELECT pg_get_viewdef('topic_question_catalog'::regclass) definition");
    const checks = await q.query(`SELECT DISTINCT c.conrelid::regclass::text relation,quote_ident(c.conname) name,pg_get_constraintdef(c.oid) definition
      FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=ANY(c.conkey)
      WHERE c.contype='c' AND a.atttypid='skill_component'::regtype`);
    const indexes = await q.query(`SELECT i.indexrelid::regclass::text name,pg_get_indexdef(i.indexrelid) definition FROM pg_index i
      WHERE i.indpred IS NOT NULL AND pg_get_expr(i.indpred,i.indrelid) LIKE '%skill_component%'`);
    await q.query('DROP VIEW topic_question_catalog');
    for (const row of checks) await q.query(`ALTER TABLE ${row.relation} DROP CONSTRAINT ${row.name}`);
    for (const row of indexes) await q.query(`DROP INDEX ${row.name}`);
    await q.query(`ALTER TYPE skill_component RENAME TO skill_component_with_full_test;
      CREATE TYPE skill_component AS ENUM ('GRAMMAR_VOCAB','READING','LISTENING','WRITING','SPEAKING')`);
    for (const {relation,col} of columns)
      await q.query(`ALTER TABLE ${relation} ALTER COLUMN ${col} TYPE skill_component USING ${col}::text::skill_component`);
    for (const row of checks) await q.query(`ALTER TABLE ${row.relation} ADD CONSTRAINT ${row.name} ${row.definition}`);
    for (const row of indexes) await q.query(row.definition);
    await q.query(`CREATE VIEW topic_question_catalog AS ${view.definition}`);
    await q.query('DROP TYPE skill_component_with_full_test');
  }
}
