import db from '../data-source';
import { AdminFullTestsService } from '../../features/full-tests/admin-full-tests.service';
import { DEFAULT_ORDER } from '../../features/full-tests/full-test.policy';

async function seed() {
  await db.initialize();
  try {
    const service = new AdminFullTestsService(db);
    const candidates = await service.candidates('EXAM');
    const results = await db.transaction(async manager => {
      await manager.query("SELECT pg_advisory_xact_lock(hashtext('seed-full-tests-exam'))");
      const [admin] = await manager.query(`SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id
        WHERE r.code='ADMIN' AND u.status='ACTIVE' ORDER BY u.id LIMIT 1`);
      if (!admin) throw new Error('An active administrator is required.');
      const results: string[] = [];
      for (let i = 0; i < 3; i++) {
        const title = 'Aptis General – Full Test 0' + (i + 1);
        const [existing] = await manager.query(
          "SELECT status FROM tests WHERE component='FULL_TEST' AND purpose='EXAM' AND title=$1", [title],
        );
        if (existing) {
          results.push(title + ' (existing: ' + existing.status + ')');
          continue;
        }
        const components = DEFAULT_ORDER.map(skill => {
          const options = candidates.filter(c => c.component === skill);
          if (!options.length) throw new Error('No eligible exam for ' + skill);
          return options[i % options.length];
        });
        const draft = await service.save(admin.id, {
          title, purpose: 'EXAM', description: '', pictureUrl: '', order: [...DEFAULT_ORDER], components,
        }, undefined, manager);
        await service.changeStatus(draft.id, admin.id, draft.version, 'publish', manager);
        results.push(title + ' (published)');
      }
      return results;
    });
    console.info(results.join('\n'));
  } finally {
    await db.destroy();
  }
}

seed().catch(error => {
  console.error(error instanceof Error ? error.message : 'Full Test seed failed.');
  process.exitCode = 1;
});
