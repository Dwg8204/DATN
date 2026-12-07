import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { persistSeedDefinitions, skillDefinitions } from './seed-sample-tests';
import { SpeakingTestsRepository } from '../../features/speaking-tests/repositories/speaking-tests.repository';
import { SpeakingTestContentService } from '../../features/speaking-tests/services/speaking-test-content.service';
import { SpeakingTestAggregate } from '../../features/speaking-tests/types/speaking-test.type';
import { WritingTestsRepository } from '../../features/writing-tests/repositories/writing-tests.repository';
import { WritingTestContentService } from '../../features/writing-tests/services/writing-test-content.service';
import { WritingTestAggregate } from '../../features/writing-tests/types/writing-test.type';

type Paper = { id: string; title: string } & (
  | { skill: 'WRITING'; parts: WritingTestAggregate['parts'] }
  | { skill: 'SPEAKING'; parts: SpeakingTestAggregate['parts'] }
);
const namespace = 'aptis4success-v1';

async function main() {
  const path = resolve(__dirname, '../../../resources', namespace + '.json');
  const catalog: Paper[] = JSON.parse(readFileSync(path, 'utf8'));
  const definitions = catalog.flatMap(paper => {
    const title = 'Aptis4Success · ' + paper.title;
    const key = namespace + ':' + paper.id;
    const defaults = { mode: 'full', purpose: 'PRACTICE', details: { title } } as const;
    return paper.skill === 'WRITING'
      ? skillDefinitions<WritingTestAggregate>(paper.skill, title, { ...defaults, parts: paper.parts }, 4,
          new WritingTestContentService(), WritingTestsRepository, key)
      : skillDefinitions<SpeakingTestAggregate>(paper.skill, title, { ...defaults, parts: paper.parts }, 4,
          new SpeakingTestContentService(), SpeakingTestsRepository, key);
  });
  for (const definition of definitions) {
    definition.test.details.title = definition.test.details.title.replace(/^\[Mẫu\]/, '[Sample]');
  }
  if (definitions.length !== 816 || new Set(definitions.map(d => d.requestId)).size !== definitions.length) {
    throw new Error('Incomplete or duplicated Aptis4Success catalog');
  }
  if (process.argv.includes('--dry-run')) {
    console.info('Validated', definitions.length, 'Aptis4Success catalog entries');
    return;
  }
  const { default: db } = await import('../data-source');
  await db.initialize();
  try {
    console.info(await db.transaction(async manager => {
      const [admin] = await manager.query(
        "SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id WHERE r.code='ADMIN' AND u.status='ACTIVE' AND u.deleted_at IS NULL ORDER BY u.created_at, u.id LIMIT 1",
      );
      return persistSeedDefinitions(manager, definitions, namespace, process.env.SAMPLE_SEED_ADMIN_ID ?? admin?.id);
    }));
  } finally {
    await db.destroy();
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
