import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { createDataSourceOptions } from '../../src/database/data-source-options';
import { seedSampleTests } from '../../src/database/seeds/seed-sample-tests';
import { AdminFullTestsService } from '../../src/features/full-tests/admin-full-tests.service';
import { DEFAULT_ORDER } from '../../src/features/full-tests/full-test.policy';

async function main() {
  const url = process.env.TEST_DATABASE_URL;
  assert.ok(url && new URL(url).pathname.endsWith('_test'), 'Dedicated *_test database required');
  const db = await new DataSource(
    createDataSourceOptions({ ...process.env, DATABASE_URL: url }),
  ).initialize();
  const runner = db.createQueryRunner();
  await runner.startTransaction();
  try {
    const manager = runner.manager;
    const id = randomUUID();
    await manager.query("INSERT INTO roles(code,name) VALUES('ADMIN','Admin') ON CONFLICT(code) DO NOTHING");
    await manager.query(
      `INSERT INTO users(id,email,password_hash,first_name,last_name,status,role_id)
      SELECT $1,$2,'fixture','Admin','Test','ACTIVE',id FROM roles WHERE code='ADMIN'`,
      [id, id + '@example.test'],
    );
    await seedSampleTests(manager, id);
    const service = new AdminFullTestsService({
      manager,
      query: manager.query.bind(manager),
      transaction: manager.transaction.bind(manager),
    } as DataSource);
    const candidates = await service.candidates('EXAM');
    const order = [...DEFAULT_ORDER].reverse();
    const components = order.map((skill) => candidates.find((c) => c.component === skill)!);
    assert.ok(components.every(Boolean));
    const usedByIds = async (): Promise<string[]> =>
      (await service.usedBy(components[0].testId)).map((row: { id: string }) => row.id).sort();
    const existingSetIds = await usedByIds();
    const draft = {
      purpose: 'EXAM' as const,
      title: 'Admin integration',
      description: '',
      pictureUrl: '',
      order,
      components: [],
    };
    const created = await service.save(id, draft);
    await assert.rejects(service.changeStatus(created.id, id, created.version, 'publish'),{code:'FULL_TEST_SET_INCOMPLETE'});
    await assert.rejects(
      service.save(
        id,
        { ...draft, components: [{ ...components[0], component: order[1] }], version: created.version },
        created.id,
      ),
    );
    const updated = await service.save(id, { ...draft, components, version: created.version }, created.id);
    await assert.rejects(service.changeStatus(created.id, id, created.version, 'publish'),{code:'FULL_TEST_SET_VERSION_CONFLICT'});
    const published = await service.changeStatus(created.id, id, updated.version, 'publish');
    assert.equal(published.version, updated.version + 1);
    assert.deepEqual(await usedByIds(), [...existingSetIds, created.id].sort());
    const list = await service.list({ purpose: 'EXAM', page: 1, pageSize: 10, search: draft.title });
    assert.equal(list.tests[0].warnings, 0);
    assert.ok((await service.previewChild(components[0].testId, components[0].snapshotId)).parts);
    const [snap] = await manager.query('SELECT snapshot FROM test_snapshots WHERE test_id=$1', [created.id]);
    assert.deepEqual(snap.snapshot.order, order);
    assert.deepEqual(
      snap.snapshot.components.map((c: { snapshotId: string }) => c.snapshotId),
      components.map((c) => c.snapshotId),
    );
    const draftTitle = draft.title + ' edited';
    const edited = await service.save(id, {...draft, title:draftTitle, components, version:published.version}, created.id);
    assert.equal(edited.status,'PUBLISHED');
    const currentTitle = async () => (await manager.query(`SELECT s.snapshot#>>'{details,title}' title FROM tests t
      JOIN test_snapshots s ON s.id=t.published_snapshot_id WHERE t.id=$1`, [created.id]))[0].title;
    assert.equal(await currentTitle(), draft.title);
    const republished = await service.changeStatus(created.id,id,edited.version,'publish');
    assert.equal(await currentTitle(),draftTitle);
    await service.changeStatus(created.id, id, republished.version, 'archive');
    assert.deepEqual(await usedByIds(), existingSetIds);
    assert.equal(
      (await manager.query('SELECT count(*)::int n FROM audit_logs WHERE entity_id=$1', [created.id]))[0].n,
      6,
    );
    console.log('Full Test admin lifecycle, validation, snapshot order, version conflicts and audit passed.');
  } finally {
    await runner.rollbackTransaction();
    await runner.release();
    await db.destroy();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
