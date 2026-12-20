import 'reflect-metadata';
import 'dotenv/config';
import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';
import { createDataSourceOptions } from '../../src/database/data-source-options';
import { StudyRepository } from '../../src/features/vocabulary/repositories/study.repository';
import { DictationRepository } from '../../src/features/vocabulary/repositories/dictation.repository';
import { DictationService } from '../../src/features/vocabulary/services/dictation.service';
import { UserNotebookRepository } from '../../src/features/vocabulary/repositories/user-notebook.repository';
import { VocabularyFoldersRepository } from '../../src/features/vocabulary/repositories/vocabulary-folders.repository';
import { StudyKind } from '../../src/features/vocabulary/dto/study-item.dto';
import { VocabularyRating } from '../../src/features/vocabulary/dto/flashcard-review.dto';
import { createValidationPipe } from '../../src/common/validation/create-validation.pipe';
import { StudyItemDto } from '../../src/features/vocabulary/dto/study-item.dto';

// Real PostgreSQL checks in one rollback-only transaction: no test users/items remain.
async function main() {
  const connection = new DataSource({ ...createDataSourceOptions(), logging: false });
  await connection.initialize();
  const runner = connection.createQueryRunner();
  await runner.connect();
  await runner.startTransaction();
  try {
    const db = { query: runner.query.bind(runner),
      transaction: (operation: (m: EntityManager) => Promise<unknown>) => runner.manager.transaction(operation) } as unknown as DataSource;
    const study = new StudyRepository(db), dictation = new DictationRepository(db);
    const grading = new DictationService(dictation), notebook = new UserNotebookRepository(db);
    const folders = new VocabularyFoldersRepository(db);
    const userA = randomUUID(), userB = randomUUID(), userC = randomUUID();
    for (const id of [userA, userB, userC]) await runner.query(`INSERT INTO users(id,email,password_hash,first_name,last_name,role_id,status)
      SELECT $1,$2,'test-only-not-a-password','DB integration','Test',id,'ACTIVE' FROM roles WHERE code='STUDENT'`, [id, `study-${id}@example.invalid`]);
    const assertEmpty = async (userId: string) => {
      const state = await study.state(userId);
      assert.deepEqual(state.words, [], 'a new notebook has no saved words');
      assert.deepEqual(state.exercises, [], 'a new notebook has no saved sentences');
      assert.deepEqual(state.progress, {});
      assert.deepEqual(state.ratings, {});
      const [row] = await runner.query('SELECT count(*)::int AS count FROM user_notebook_items WHERE user_id=$1', [userId]);
      assert.equal(row.count, 0, 'reading study data does not insert notebook items');
    };
    await assertEmpty(userA); await assertEmpty(userB); await assertEmpty(userA);
    await study.previewBulk(userB, []);
    await assertEmpty(userB);
    // Simulate notebooks populated by the previous version, which must remain intact.
    for (const userId of [userA, userB]) {
      await runner.query(`INSERT INTO user_notebook_items(user_id,folder_id,item_type,vocabulary_entry_id,legacy_key,saved_at)
        SELECT $1,default_folder_id,'WORD',id,'legacy:' || source_key,now() FROM vocabulary_entries
        WHERE owner_id IS NULL AND source_key IS NOT NULL`, [userId]);
      await runner.query(`INSERT INTO user_notebook_items(user_id,folder_id,item_type,custom_content,dictation_exercise_id,legacy_key,saved_at)
        SELECT $1,folder_id,'SENTENCE',jsonb_build_object('word',title,'meaning',transcript,'accent',locale),
          id,'legacy:' || source_key,now() FROM dictation_exercises
        WHERE created_by IS NULL AND source_key IS NOT NULL AND status='PUBLISHED'`, [userId]);
    }
    const a = await study.state(userA), b = await study.state(userB);
    assert.equal(a.words.length, 10); assert.equal(a.exercises.length, 5);
    assert.deepEqual(await study.state(userA), a, 'existing notebook data is preserved across reads');
    assert.notEqual(a.words[0].id, b.words[0].id, 'notebook items belong to individual users');
    const screenshotRow = { rowNumber: 2, word: 'accomplish', pronunciation: '/əˈkʌm.plɪʃ/',
      word_type: 'Verb', vietnamese_meaning: 'Hoàn thành, đạt được',
      example_sentence: 'Hoàn thành, đạt được', topic: 'Education' };
    assert.deepEqual((await study.previewBulk(userA, [screenshotRow])).counts,
      { ready: 1, duplicate: 0, error: 0 }, 'the six columns shown in the user file pass backend preview');
    await study.previewBulk(userC, [screenshotRow]);
    await assertEmpty(userC);
    await study.importBulk(userC, { clientRequestId: randomUUID(), rows: [screenshotRow] });
    const firstImport = await study.state(userC);
    assert.deepEqual(firstImport.words.map(w => w.word), ['accomplish'], 'first file import adds only the requested word');
    assert.deepEqual(firstImport.exercises, [], 'file import does not seed lessons');

    const folder = await folders.create(userA, { name: 'Integration private' });
    assert.equal((await folders.create(userA, { name: 'integration private' })).id, folder.id, 'topic creation can be retried');
    const wordDto = { kind: StudyKind.WORD, folderId: folder.id, word: 'unique test word', meaning: 'từ thử', clientRequestId: randomUUID() };
    const word = await study.create(userA, wordDto);
    assert.equal((await study.create(userA, wordDto)).id, word.id, 'item creation can be retried');
    await assert.rejects(study.create(userA, { ...wordDto, meaning: 'different' }), /identifier already used/);
    await assert.rejects(study.create(userB, { ...wordDto, clientRequestId: randomUUID() }), /Topic not found/);
    await assert.rejects(study.update(userB, word.id, wordDto), /not found/);
    await assert.rejects(study.remove(userB, word.id), /not found/);
    assert.ok(!(await study.state(userB)).words.some(w => w.id === word.id), 'no cross-account word leakage');
    await study.update(userA, word.id, { ...wordDto, word: 'edited test word' });
    assert.equal((await study.state(userA)).words.find(w => w.id === word.id)?.word, 'edited test word');
    const bulkRows = [
      { rowNumber: 2, word: 'fresh phrase', pronunciation: '/freʃ/', word_type: 'phrase', vietnamese_meaning: 'cụm từ mới', example_sentence: '', topic: 'integration PRIVATE' },
      { rowNumber: 3, word: 'fresh phrase', pronunciation: '/freʃ/', word_type: 'phrase', vietnamese_meaning: 'cụm từ mới', example_sentence: '', topic: 'Integration private' },
      { rowNumber: 4, word: 'another phrase', pronunciation: '/əˈnʌðə/', word_type: 'phrase', vietnamese_meaning: 'cụm khác', example_sentence: 'An example.', topic: 'Bulk new folder' },
    ];
    const bulkPreview = await study.previewBulk(userA, bulkRows);
    assert.deepEqual(bulkPreview.counts, { ready: 2, duplicate: 1, error: 0 });
    assert.deepEqual(bulkPreview.newFolders, ['Bulk new folder']);
    const bulkRequest = { clientRequestId: randomUUID(), rows: bulkRows };
    const bulkResult = await study.importBulk(userA, bulkRequest);
    assert.deepEqual(bulkResult, { created: 2, duplicate: 1, foldersCreated: ['Bulk new folder'] });
    assert.deepEqual(await study.importBulk(userA, bulkRequest), bulkResult, 'network retry is idempotent');
    await assert.rejects(study.importBulk(userA, { ...bulkRequest, rows: bulkRows.slice(0, 1) }), /identifier already used/);
    assert.equal((await study.previewBulk(userA, bulkRows)).counts.duplicate, 3, 'saved words are detected as duplicates');
    assert.equal((await study.state(userA)).words.find(w => w.word === 'fresh phrase')?.example, '', 'example can be empty');
    assert.ok(!(await study.state(userB)).words.some(w => w.word === 'fresh phrase'), 'imports stay in the owner account');
    const invalidRows = [{ ...bulkRows[0], rowNumber: 5, word: 'invalid bulk', vietnamese_meaning: '中文' }];
    assert.equal((await study.previewBulk(userA, invalidRows)).counts.error, 1);
    await assert.rejects(study.importBulk(userA, { clientRequestId: randomUUID(), rows: invalidRows }), /Correct the highlighted rows/);
    assert.ok(!(await study.state(userA)).words.some(w => w.word === 'invalid bulk'), 'invalid import is atomic');
    const review = { notebookItemId: word.id, clientEventId: randomUUID(), rating: VocabularyRating.KNOWN };
    assert.equal(await notebook.recordReviewEvent(userB, review), false);
    await notebook.recordReviewEvent(userA, review); await notebook.recordReviewEvent(userA, review);
    const [reviewed] = await runner.query('SELECT review_count FROM user_notebook_items WHERE id=$1', [word.id]);
    assert.equal(reviewed.review_count, 1, 'review retry does not increment twice');
    assert.equal((await study.state(userA)).ratings[word.id], 'know');

    const sentence = await study.create(userA, { kind: StudyKind.SENTENCE, folderId: folder.id, word: 'Practice test', meaning: "I don't give up." });
    const exercise = (await study.state(userA)).exercises.find(e => e.notebookId === sentence.id)!;
    assert.equal(await dictation.findExerciseById(exercise.id, userB), null);
    await assert.rejects(grading.submitAttempt(userB, { exerciseId: exercise.id, typedText: "I don't give up." }), /not found/);
    const submission = { exerciseId: exercise.id, typedText: "I don't give up.", hintUsed: false, playbackRate: 0.85, playbackCount: 2, clientEventId: randomUUID() };
    const good = await grading.submitAttempt(userA, submission);
    assert.equal(Number(good.data.accuracy), 100);
    assert.equal((await grading.submitAttempt(userA, submission)).data.id, good.data.id);
    await assert.rejects(grading.submitAttempt(userA, { ...submission, typedText: 'changed' }), /identifier already used/);
    await grading.submitAttempt(userA, { ...submission, typedText: 'wrong', clientEventId: randomUUID() });
    const p = (await study.state(userA)).progress[exercise.id] as { attempts: number; lastAccuracy: number; bestAccuracy: number };
    assert.deepEqual([p.attempts, p.lastAccuracy, p.bestAccuracy], [2, 0, 100], 'DB returns latest score, not highest');
    const [snapshot] = await runner.query('SELECT exercise_snapshot FROM dictation_attempts WHERE id=$1', [good.data.id]);
    assert.equal(snapshot.exercise_snapshot.transcript, "I don't give up.");

    const seed = a.exercises[0];
    await study.update(userA, seed.notebookId, { kind: StudyKind.SENTENCE, folderId: seed.folderId, word: 'My version', meaning: 'A personal sentence.' });
    assert.equal((await study.state(userB)).exercises.find(e => e.id === seed.id)?.title, seed.title, 'editing a seed does not change other users');
    const personalCopy = (await study.state(userA)).exercises.find(e => e.notebookId === seed.notebookId)!;
    assert.notEqual(personalCopy.id, seed.id);
    assert.equal(await dictation.findExerciseById(personalCopy.id, userB), null);

    const legacy = { topics: ['Old browser topic'], items: [{ legacyId: 'browser-sentence', kind: StudyKind.SENTENCE,
      word: 'Old browser sentence', meaning: 'I keep my old data.', topic: 'Old browser topic',
      progress: { attempts: 3, lastAccuracy: 60, bestAccuracy: 90 } }] };
    await study.importBrowser(userC, legacy);
    const browserImport = await study.state(userC);
    assert.deepEqual(browserImport.words.map(w => w.word), ['accomplish']);
    assert.deepEqual(browserImport.exercises.map(e => e.title), ['Old browser sentence'], 'browser import adds only requested content');
    assert.equal((await study.importBrowser(userA, legacy)).imported, 1);
    assert.equal((await study.importBrowser(userA, legacy)).imported, 0, 'legacy import is idempotent');
    const imported = (await study.state(userA)).exercises.find(e => e.legacyId === 'browser-sentence')!;
    assert.equal(((await study.state(userA)).progress[imported.id] as { imported: boolean }).imported, true);
    await grading.submitAttempt(userA, { exerciseId: imported.id, typedText: 'wrong', clientEventId: randomUUID() });
    assert.equal(((await study.state(userA)).progress[imported.id] as { lastAccuracy: number }).lastAccuracy, 0, 'new graded result wins over imported score');

    await study.remove(userA, sentence.id);
    assert.equal(await dictation.findExerciseById(exercise.id, userA), null, 'deleted personal sentence is unavailable');
    await study.remove(userA, a.words[0].id);
    assert.ok(!(await study.state(userA)).words.some(w => w.id === a.words[0].id), 'reading does not resurrect deleted seeds');
    await study.remove(userA, word.id);
    assert.ok(!(await study.state(userA)).words.some(w => w.id === word.id));

    const validation = createValidationPipe();
    await assert.rejects(validation.transform({ ...wordDto, word: '  ' }, { type: 'body', metatype: StudyItemDto }), /should not be empty/);
    await assert.rejects(validation.transform({ ...wordDto, userId: userB }, { type: 'body', metatype: StudyItemDto }), /not an accepted field/);
    console.log('PASS: PostgreSQL CRUD, account isolation, copy-on-write, server grading/latest score, retry deduplication, import, deletion, DTO validation.');
  } finally {
    await runner.rollbackTransaction();
    await runner.release();
    await connection.destroy();
  }
}
main().catch(error => { console.error(error instanceof Error ? error.stack : 'Integration check failed'); process.exitCode = 1; });
