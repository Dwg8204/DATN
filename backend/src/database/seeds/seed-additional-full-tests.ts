import db from '../data-source';
import { AdminFullTestsService } from '../../features/full-tests/admin-full-tests.service';
import { DEFAULT_ORDER, standaloneEligibilityPolicy } from '../../features/full-tests/full-test.policy';
import { FullTestSetsRepository, SetRow } from '../../features/full-tests/repositories/full-test-sets.repository';
import { Selection } from '../../features/full-tests/repositories/session-selection';

type Part = Pick<Selection, 'component' | 'testId' | 'snapshotId'>;

async function seed() {
  await db.initialize();
  try {
    return await db.transaction(async manager => {
      await manager.query("SELECT pg_advisory_xact_lock(hashtext('seed-additional-full-tests-v1'))");
      const existing: SetRow[] = await manager.query(
        "SELECT title, purpose, status, part_contents FROM tests WHERE component='FULL_TEST' ORDER BY id",
      );
      // The same full-skill paper may have separate IDs for practice and exam.
      const fingerprints: Array<{ id: string; hash: string }> = await manager.query(
        "SELECT id, md5((snapshot->'parts')::text) AS hash FROM test_snapshots WHERE snapshot->>'mode'='full'",
      );
      const hashes = new Map(fingerprints.map(row => [row.id, row.hash]));
      function matches(a: Part, b: Part) {
        return a.component === b.component && (a.testId === b.testId ||
          (hashes.has(a.snapshotId) && hashes.get(a.snapshotId) === hashes.get(b.snapshotId)));
      }
      const used = existing.map(row => row.part_contents.components);
      function compatible(parts: Part[]) {
        return used.every(other => parts.filter(p => other.some(q => matches(p, q))).length <= 2);
      }

      const [admin] = await manager.query(`SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id
        WHERE r.code='ADMIN' AND u.status='ACTIVE' ORDER BY u.id LIMIT 1`);
      if (!admin) throw new Error('An active administrator is required.');
      const service = new AdminFullTestsService(db);
      let created = 0;
      for (const purpose of ['PRACTICE', 'EXAM'] as const) {
        const candidates = await FullTestSetsRepository.candidates(manager, purpose, standaloneEligibilityPolicy());
        for (let i = 1; i <= 5; i++) {
          const title = 'Aptis General – ' + (purpose === 'EXAM' ? 'Thi thử' : 'Luyện tập') + ' tổng hợp ' + String(i).padStart(2, '0');
          const prior = existing.filter(row => row.title === title && row.purpose === purpose);
          if (prior.length) {
            const parts = prior[0].part_contents.components;
            if (prior.length !== 1 || prior[0].status !== 'PUBLISHED' ||
                !DEFAULT_ORDER.every(skill => parts.filter(p => p.component === skill).length === 1) ||
                used.some(other => other !== parts && parts.filter(p => other.some(q => matches(p, q))).length > 2)) {
              throw new Error('Existing set needs review: ' + title);
            }
            continue;
          }
          const usage = (p: Part) => used.filter(other => other.some(q => matches(p, q))).length;
          const pools = DEFAULT_ORDER.map(skill => candidates.filter(c => c.component === skill)
            .sort((a, b) => usage(a) - usage(b)));
          function select(parts: Selection[]): Selection[] | undefined {
            if (parts.length === pools.length) return parts;
            for (const candidate of pools[parts.length]) {
              const next = [...parts, candidate];
              if (!compatible(next)) continue;
              const result = select(next);
              if (result) return result;
            }
          }
          const components = select([]);
          if (!components) throw new Error('Not enough distinct eligible papers for ' + title);
          const draft = await service.save(admin.id, { title, purpose, description: '', pictureUrl: '',
            order: [...DEFAULT_ORDER], components }, undefined, manager);
          await service.changeStatus(draft.id, admin.id, draft.version, 'publish', manager);
          used.push(components);
          created++;
        }
      }
      return created;
    });
  } finally {
    await db.destroy();
  }
}

seed().then(count => console.info('Published ' + count + ' new Full Tests; 5 practice and 5 exam sets verified.'))
  .catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
