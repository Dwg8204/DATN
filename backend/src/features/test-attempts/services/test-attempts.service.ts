import { presentHistoryRows } from './history-rows';
import { attemptMetadata } from '../../full-tests/attempt-metadata';
import { createSkillAttempt } from '../repositories/create-skill-attempt';
import { advanceSession, lockSession, requireOpen, requireExamResults } from '../../full-tests/repositories/full-test-sessions.repository';
import { PersonalizationProgressService } from '../../personalization/services/personalization-progress.service';
import { isSpeakingPart, presentSpeakingResult } from '../assessments/speaking-result-policy';
import { SpeakingAiConfig } from './speaking-ai-config.service';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { WritingAssessmentCoordinator } from '../../writing-assessment/services/writing-assessment-coordinator.service';
import { EntityManager } from 'typeorm';
import { writingPart, writingSummary } from '../../writing-assessment/services/writing-result-presenter.service';
import { ApplicationError } from '../../../common/errors/application.error';
import { paginate } from '../../../common/pagination/pagination.dto';
import { AuthUser } from '../../auth/types/auth-user.type';
import { AssessmentPaperFactory } from '../assessments/assessment-paper.factory';
import { applyAnswerChanges } from '../assessments/answer-policy';
import { ObjectiveGraderService } from '../assessments/objective-grader.service';
import { isLegacyListeningResult, legacyListeningAnswers, normalizeLegacyListeningResult } from '../assessments/legacy-listening.adapter';
import { AttemptHistoryQueryDto, SaveProgressDto, SubmitAttemptDto } from '../dto/attempt.dto';
import { TestAttemptsRepository } from '../repositories/test-attempts.repository';
import { AssessmentPaper, AssessmentResult, AttemptRow, LockedAttemptRow, ProgressRow, SkillComponent } from '../types/attempt.type';
import { estimateCefr } from '../policies/exam-cefr.policy';
import { presentAssessmentResult } from '../assessments/result-presentation';
import { readingCefrEstimate } from '../policies/reading-cefr.policy';

const COMPONENTS: SkillComponent[] = ['GRAMMAR_VOCAB', 'READING', 'LISTENING', 'WRITING', 'SPEAKING'];

@Injectable()
export class TestAttemptsService {
  private readonly logger = new Logger(TestAttemptsService.name);
  private readonly expiryRetries = new Map<string, { retryAt: number; failures: number }>();
  constructor(
    private readonly repository: TestAttemptsRepository,
    private readonly paperFactory: AssessmentPaperFactory,
    private readonly grader: ObjectiveGraderService,
    @Optional() private readonly writing?: WritingAssessmentCoordinator,
    @Optional() private readonly speaking?: SpeakingAiConfig,
    @Optional() private readonly personalization?: PersonalizationProgressService,
  ) {}

  async start(testId: string, attemptId: string, actor: AuthUser, expectedMode?: string, expectedComponent?: SkillComponent, feedbackLocale: 'vi' | 'en' = 'vi') {
    const attempt = await this.repository.dataSource.transaction(async manager => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))', [actor.id, testId]);
      const existingId = await this.repository.find(attemptId, actor.id, manager);
      if (existingId) {
        if (existingId.full_test_attempt_id || existingId.test_id !== testId) this.conflict('This attempt ID belongs to another test.');
        if (existingId.purpose !== 'EXAM') this.conflict('This attempt belongs to the practice flow.');
        this.assertComponent(expectedComponent, existingId.component);
        this.assertMode(expectedMode, existingId.scope, existingId.part_number);
        return existingId;
      }
      if (await this.repository.idExists(attemptId, manager)) this.conflict('This attempt ID is already in use.');
      const active = await this.repository.active(testId, actor.id, manager);
      if (active) {
        this.assertComponent(expectedComponent, active.component);
        this.assertMode(expectedMode, active.scope, active.part_number);
        return active;
      }
      const test = await this.repository.published(testId, manager);
      if (!test) throw new ApplicationError('TEST_NOT_PUBLISHED', 'This test is unavailable.', 404);
      if (test.purpose !== 'EXAM' || test.scope !== 'FULL_SKILL') {
        throw new ApplicationError('EXAM_FULL_TEST_REQUIRED', 'Only full exam tests can be started from the test flow.', 422);
      }
      this.assertComponent(expectedComponent, test.component);
      if (test.schema_version !== 1) throw new ApplicationError('ATTEMPT_INVALID_SNAPSHOT', 'Unsupported test version.', 422);
      const paper = await this.paperFactory.getOrBuild(test.snapshot_id, test.component,
        () => this.repository.snapshot(test.snapshot_id, manager));
      if (expectedMode && paper.mode !== expectedMode) {
        throw new ApplicationError('ATTEMPT_MODE_MISMATCH', 'The published test mode has changed. Refresh the test list.', 409);
      }
      const scope = paper.mode === 'full' ? 'FULL_SKILL' : 'PART';
      const partNumber = scope === 'PART' ? Number(paper.mode.slice(4)) : null;
      await createSkillAttempt(manager,{id:attemptId, studentId:actor.id, snapshotId:test.snapshot_id, component:test.component,
        purpose:'EXAM',scope,partNumber,feedbackLocale:feedbackLocale});
      const created = await this.repository.find(attemptId, actor.id, manager);
      if (!created) throw new Error('New attempt was not found.');
      return created;
    });
    return this.present(attempt);
  }

  async get(attemptId: string, actor: AuthUser) {
    return this.present(await this.owned(attemptId, actor));
  }

  async save(attemptId: string, actor: AuthUser, dto: SaveProgressDto) {
    const metadata = await this.repository.metadata(attemptId, actor.id);
    if (!metadata) this.notFound();
    if (metadata.purpose !== 'EXAM') this.conflict('Practice attempts cannot be autosaved through the exam flow.');
    const paper = await this.paperFactory.getOrBuild(metadata.snapshot_id, metadata.component,
      () => this.repository.snapshot(metadata.snapshot_id));
    return this.repository.dataSource.transaction(async manager => {
      const parent = metadata.full_test_attempt_id ? await lockSession(manager, metadata.full_test_attempt_id, actor.id) : null;
      const progress = await this.repository.progress(attemptId, manager, true);
      const attempt = await this.repository.lockAttempt(attemptId, actor.id, manager);
      if (!progress || !attempt) this.notFound();
      const serverTime = await this.repository.serverTime(manager);
      if (parent) requireOpen(parent,attempt.component,serverTime);
      this.assertWritable(attempt, progress, dto.expectedRevision, serverTime);
      if (attempt.snapshot_id !== metadata.snapshot_id) this.conflict('This test changed while saving.');
      const answers = applyAnswerChanges(progress.answers, dto.changes, paper.items);
      if (dto.currentQuestionKey && !paper.items.some(item => item.key === dto.currentQuestionKey)) {
        throw new ApplicationError('ATTEMPT_UNKNOWN_QUESTION', 'Current question does not belong to this test.', 422);
      }
      const navigation = dto.currentQuestionKey ? { currentQuestionKey: dto.currentQuestionKey } : progress.progress;
      const saved = await this.repository.saveProgress(manager, attemptId, answers, progress.revision + 1, navigation);
      return { attemptId, revision: saved.revision, savedAt: saved.saved_at, progress: saved.progress };
    });
  }

  async submit(attemptId: string, actor: AuthUser, dto: SubmitAttemptDto) {
    const metadata = await this.repository.metadata(attemptId, actor.id);
    if (!metadata) this.notFound();
    if (metadata.purpose !== 'EXAM') this.conflict('Practice attempts must be completed through the practice flow.');
    const paper = await this.paperFactory.getOrBuild(metadata.snapshot_id, metadata.component,
      () => this.repository.snapshot(metadata.snapshot_id));
    const response = await this.repository.dataSource.transaction(async manager => {
      // All writers lock progress first and then the attempt row.
      const parent = metadata.full_test_attempt_id ? await lockSession(manager, metadata.full_test_attempt_id, actor.id) : null;
      const progress = await this.repository.progress(attemptId, manager, true);
      const attempt = await this.repository.lockAttempt(attemptId, actor.id, manager);
      if (!progress || !attempt) this.notFound();
      if (parent && attempt.status === 'SUBMITTED') return this.sectionReceipt(attempt,parent.id);
      if (attempt.status === 'SUBMITTED') return this.resultSummary(attempt, progress.answers, paper, manager);
      if (attempt.status !== 'IN_PROGRESS' || progress.sealed_at) this.conflict('This test has already been submitted.');
      if (attempt.snapshot_id !== metadata.snapshot_id) this.conflict('This test changed while submitting.');
      const serverTime = await this.repository.serverTime(manager);
      if (parent) requireOpen(parent,attempt.component,serverTime);
      const expired = !!attempt.expires_at && new Date(attempt.expires_at).getTime() <= new Date(serverTime).getTime();
      // Once time has expired, the database snapshot is authoritative. Accept a stale client
      // revision so a lost autosave response cannot prevent the server from sealing the attempt.
      if (!expired) this.assertRevision(progress, dto.expectedRevision);
      const answers = expired ? progress.answers : applyAnswerChanges(progress.answers, dto.finalChanges ?? {}, paper.items);
      if (!expired && dto.finalChanges && Object.keys(dto.finalChanges).length) {
        await this.repository.saveProgress(manager, attemptId, answers, progress.revision + 1, progress.progress);
      }
      if (metadata.component === 'WRITING' && dto.feedbackLocale) {
        await manager.query('UPDATE test_attempts SET feedback_locale=$2 WHERE id=$1 AND component=\'WRITING\'', [attemptId, dto.feedbackLocale]);
      }
      const submittedAt = expired ? attempt.expires_at ?? serverTime : serverTime;
      const completed = await this.sealExam(manager,attempt,paper,answers,submittedAt);
      if (parent) {
        await advanceSession(manager,parent,completed.component,new Date(submittedAt));
        return this.sectionReceipt(completed,parent.id);
      }
      return this.resultSummary(completed, answers, paper, manager);
    });
    await this.personalization?.afterLearning(actor.id);
    return response;
  }

  async result(attemptId: string, actor: AuthUser) {
    const attempt = await this.ownedSummary(attemptId, actor);
    if (attempt.full_test_attempt_id) await requireExamResults(this.repository.dataSource.manager,attempt.full_test_attempt_id);
    if (attempt.status !== 'SUBMITTED') throw new ApplicationError('ATTEMPT_NOT_SUBMITTED', 'Submit this test before viewing its result.', 409);
    const progress = await this.repository.progress(attemptId);
    const paper = attempt.component === 'READING'
      ? await this.paperFactory.getOrBuild(attempt.snapshot_id, attempt.component, () => this.repository.snapshot(attempt.snapshot_id))
      : undefined;
    return {...await this.resultSummary(attempt, progress?.answers, paper), fullTest: attempt.full_test_attempt_id ? await attemptMetadata(this.repository.dataSource.manager, attempt.full_test_attempt_id, attempt.component) : null};
  }

  async details(attemptId: string, partNumber: number, actor: AuthUser) {
    const attempt = await this.owned(attemptId, actor);
    if (attempt.full_test_attempt_id) await requireExamResults(this.repository.dataSource.manager,attempt.full_test_attempt_id);
    if (attempt.status !== 'SUBMITTED' || !attempt.result) {
      throw new ApplicationError('ATTEMPT_NOT_SUBMITTED', 'Submit this test before viewing its answers.', 409);
    }
    const paper = await this.paperFactory.getOrBuild(attempt.snapshot_id, attempt.component,
      () => this.repository.snapshot(attempt.snapshot_id));
    const legacyResult = attempt.component === 'LISTENING' && isLegacyListeningResult(attempt.result) ? attempt.result : null;
    const progress = legacyResult ? null : await this.repository.progress(attemptId);
    if (!progress && !legacyResult) this.notFound();
    const items = paper.items.filter(item => item.partNumber === partNumber);
    if (!items.length) throw new ApplicationError('ATTEMPT_PART_NOT_FOUND', 'This part does not belong to the test.', 404);
    const result = legacyResult ? normalizeLegacyListeningResult(legacyResult) : attempt.result;
    if (!result || !('items' in result) || !Array.isArray(result.items)) {
      throw new ApplicationError('ATTEMPT_RESULT_UNSUPPORTED', 'This result format is not supported.', 422);
    }
    const part = paper.parts[String(partNumber)] as { options?: Array<{ id: string; text: string }> };
    const answers = legacyResult ? legacyListeningAnswers(partNumber, legacyResult, part.options ?? []) : progress!.answers;
    const outcomes = new Map(result.items.map(outcome => [outcome.key, outcome]));
    return {
      attemptId, component: attempt.component, partNumber, paper: paper.parts[String(partNumber)],
      ...(attempt.component === 'WRITING' ? { writing: writingPart(result as AssessmentResult, attempt.component, partNumber, attempt.assessment_revision) } : {}),
      items: items.map(item => ({
        key: item.key,
        selectedAnswer: answers[item.key] ?? null,
        correctAnswer: item.correctOptionId ?? null,
        explanation: item.explanation ?? null,
        sampleAnswer: item.sampleAnswer ?? null,
        outcome: outcomes.get(item.key) ?? null,
        assessment: outcomes.get(item.key)?.assessment ?? null,
      })),
    };
  }

  async history(actor: AuthUser, query: AttemptHistoryQueryDto) {
    if (query.component && query.component !== 'FULL_TEST' && !COMPONENTS.includes(query.component as SkillComponent)) {
      throw new ApplicationError('ATTEMPT_INVALID_COMPONENT', 'Choose a valid skill.', 400);
    }
    const found = await this.repository.history({...query, studentId:actor.id, purpose:'EXAM'});
    return { ...paginate(presentHistoryRows(found.rows), found.total, query), skillTotal: found.skillTotal };
  }

  async states(actor: AuthUser, rawTestIds: string) {
    const testIds = [...new Set(rawTestIds.split(',').map(id => id.trim()).filter(Boolean))];
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!testIds.length || testIds.length > 100 || testIds.some(id => !uuid.test(id))) {
      throw new ApplicationError('ATTEMPT_INVALID_TEST_IDS', 'Choose between 1 and 100 valid tests.', 400);
    }
    return { data: presentHistoryRows(await this.repository.states(actor.id, testIds, 'EXAM')) };
  }

  async finalizeExpiredBatch(limit = 25): Promise<number> {
    let processed = 0;
    for (let index = 0; index < limit; index += 1) {
      let attemptId: string | undefined;
      let studentId: string | undefined;
      try {
        const found = await this.repository.dataSource.transaction(async manager => {
          const now = Date.now();
          const excluded = [...this.expiryRetries].filter(([, retry]) => retry.retryAt > now).map(([id]) => id);
          const [progress] = await this.repository.dueProgress(manager, excluded);
          if (!progress) return false;
          attemptId = progress.attempt_id;
          studentId = progress.student_id;
          const attempt = await this.repository.lockAttempt(progress.attempt_id, progress.student_id, manager);
          if (!attempt || attempt.status !== 'IN_PROGRESS') return true;
          await this.sealSaved(manager, attempt, progress, attempt.expires_at ?? undefined);
          this.expiryRetries.delete(attempt.id);
          return true;
        });
        if (!found) break;
        if (studentId) await this.personalization?.afterLearning(studentId);
        processed += 1;
      } catch (error) {
        if (!attemptId) throw error;
        const failures = (this.expiryRetries.get(attemptId)?.failures ?? 0) + 1;
        this.expiryRetries.set(attemptId, { failures, retryAt: Date.now() + Math.min(30_000 * 2 ** (failures - 1), 300_000) });
        this.logger.error(`Could not finalize expired attempt ${attemptId}. Retrying later.`, error instanceof Error ? error.stack : undefined);
      }
    }
    return processed;
  }

  async sealSaved(manager: EntityManager, attempt: LockedAttemptRow, progress: ProgressRow, submittedAt?: Date) {
    const paper = await this.paperFactory.getOrBuild(attempt.snapshot_id, attempt.component,
      () => this.repository.snapshot(attempt.snapshot_id, manager));
    return this.sealExam(manager,attempt,paper,progress.answers,submittedAt);
  }

  private async sealExam(manager: EntityManager, attempt: LockedAttemptRow, paper: AssessmentPaper,
    answers: ProgressRow['answers'], submittedAt?: Date) {
    const graded = this.grader.grade(paper.items, answers, attempt.component);
    const result = this.writing?.prepare(graded, attempt.component) ?? graded;
    await manager.query('UPDATE attempt_progress SET sealed_at=now() WHERE attempt_id=$1 AND sealed_at IS NULL', [attempt.id]);
    const completed = await this.repository.complete(manager, attempt.id, result, submittedAt,
      this.estimatedCefr(attempt.component, result.score, result.maxScore));
    return this.writing && attempt.component === 'WRITING' ? this.writing.enqueue(manager, completed) : completed;
  }

  private sectionReceipt(attempt: LockedAttemptRow, sessionId:string) {
    return {attemptId:attempt.id,sessionId,status:attempt.status,submittedAt:attempt.submitted_at,score:null,result:null};
  }

  private async present(attempt: AttemptRow) {
    const [progress, serverTime] = await Promise.all([
      this.repository.progress(attempt.id), this.repository.serverTime(),
    ]);
    const legacyResult = attempt.component === 'LISTENING' && isLegacyListeningResult(attempt.result) ? attempt.result : null;
    if (!progress && !legacyResult) this.notFound();
    const paper = await this.paperFactory.getOrBuild(attempt.snapshot_id, attempt.component,
      () => this.repository.snapshot(attempt.snapshot_id));
    const answers = legacyResult
      ? Object.assign({}, ...[1, 2, 3, 4].map(partNumber => {
        const part = paper.parts[String(partNumber)] as { options?: Array<{ id: string; text: string }> } | undefined;
        return legacyListeningAnswers(partNumber, legacyResult, part?.options ?? []);
      })) : progress!.answers;
    const effectiveStatus = progress?.sealed_at ? 'SUBMITTED' : attempt.status;
    return {
      attemptId: attempt.id, fullTest: attempt.full_test_attempt_id ? await attemptMetadata(this.repository.dataSource.manager, attempt.full_test_attempt_id, attempt.component) : null, testId: attempt.test_id, snapshotVersion: attempt.version,
      component: attempt.component, purpose: attempt.purpose, scope: attempt.scope, partNumber: attempt.part_number,
      status: effectiveStatus, gradingStatus: attempt.grading_status,
      startedAt: attempt.started_at, expiresAt: attempt.expires_at, serverTime,
      canAnswer: effectiveStatus === 'IN_PROGRESS' && !progress?.sealed_at &&
        (!attempt.expires_at || new Date(attempt.expires_at).getTime() > new Date(serverTime).getTime()),
      revision: progress?.revision ?? 0, answers, progress: progress?.progress ?? {}, paper: this.safePaper(paper),
    };
  }

  private safePaper(paper: AssessmentPaper) {
    return { component: paper.component, title: paper.title, mode: paper.mode, parts: paper.parts,
      items: paper.items.map(({ key, partNumber, kind, optionIds, maxCharacters }) =>
        ({ key, partNumber, kind, optionIds, ...(maxCharacters ? { maxCharacters } : {}) })) };
  }

  async retryWriting(attemptId: string, actor: AuthUser) {
    if (!this.writing) throw new ApplicationError('WRITING_AI_DISABLED', 'Writing assessment is not enabled.', 503);
    return this.writing.retry(attemptId, actor.id, 'EXAM');
  }

  private async resultSummary(attempt: LockedAttemptRow, answers?: ProgressRow['answers'], paper?: AssessmentPaper, manager?: EntityManager) {
    const cefrEstimate = readingCefrEstimate(attempt);
    const result = attempt.component === 'LISTENING' && isLegacyListeningResult(attempt.result)
      ? normalizeLegacyListeningResult(attempt.result) : attempt.result;
    const presented = presentSpeakingResult(presentAssessmentResult(result as AssessmentResult | null, answers, paper), attempt);
    return { attemptId: attempt.id, testId: attempt.test_id ?? null, title: attempt.test_title ?? null, component: attempt.component,
      purpose: attempt.purpose,
      scope: attempt.scope, partNumber: attempt.part_number, assessmentRevision: attempt.assessment_revision,
      status: attempt.status, gradingStatus: attempt.grading_status,
      score: attempt.score == null ? null : Number(attempt.score),
      maxScore: attempt.max_score == null ? null : Number(attempt.max_score),
      estimatedCefr: attempt.component === 'READING' ? cefrEstimate?.level ?? null : isSpeakingPart(attempt) ? null : attempt.estimated_cefr,
      ...(attempt.component === 'READING' ? { cefrEstimate } : {}),
      ...(attempt.component === 'WRITING' && this.writing ? { assessment: await this.writing.status(attempt, manager) } : {}),
      ...(attempt.component === 'SPEAKING' && this.speaking ? { assessment: { enabled: this.speaking.enabled,
        ...await this.repository.speakingAssessmentStatus(attempt.id, manager) } } : {}),
      result: writingSummary(presented, attempt.component), submittedAt: attempt.submitted_at,
      completedAt: attempt.completed_at, startedAt: attempt.started_at, expiresAt: attempt.expires_at,
      submittedAfterExpiry: !!attempt.expires_at && !!attempt.submitted_at &&
        new Date(attempt.submitted_at).getTime() >= new Date(attempt.expires_at).getTime() };
  }

  private async owned(attemptId: string, actor: AuthUser) {
    const attempt = await this.repository.find(attemptId, actor.id);
    if (!attempt) this.notFound();
    return attempt;
  }

  private async ownedSummary(attemptId: string, actor: AuthUser) {
    const attempt = await this.repository.findSummary(attemptId, actor.id);
    if (!attempt) this.notFound();
    return attempt;
  }

  private assertWritable(attempt: LockedAttemptRow, progress: ProgressRow, expectedRevision: number, serverTime?: Date) {
    if (attempt.status !== 'IN_PROGRESS' || progress.sealed_at) this.conflict('This test has already been submitted.');
    if (serverTime && attempt.expires_at && new Date(attempt.expires_at).getTime() <= new Date(serverTime).getTime()) {
      throw new ApplicationError('ATTEMPT_EXPIRED', 'The time limit has expired. Submit the saved answers to see your result.', 409);
    }
    this.assertRevision(progress, expectedRevision);
  }

  private assertRevision(progress: ProgressRow, expectedRevision: number) {
    if (progress.revision !== expectedRevision) {
      throw new ApplicationError('ATTEMPT_REVISION_CONFLICT', 'Your progress changed elsewhere. Reload before saving.', 409,
        { currentRevision: progress.revision });
    }
  }

  private estimatedCefr(component: SkillComponent, score: number | null, maxScore: number | null): string | null {
    return score != null && maxScore != null ? estimateCefr(component, score, maxScore) : null;
  }

  private notFound(): never { throw new ApplicationError('ATTEMPT_NOT_FOUND', 'Test attempt not found.', 404); }
  private conflict(message: string): never { throw new ApplicationError('ATTEMPT_CONFLICT', message, 409); }

  private assertMode(expectedMode: string | undefined, scope: AttemptRow['scope'], partNumber: number | null): void {
    if (!expectedMode) return;
    const actualMode = scope === 'FULL_SKILL' ? 'full' : `part${partNumber}`;
    if (actualMode !== expectedMode) {
      throw new ApplicationError('ATTEMPT_MODE_MISMATCH', 'An active test uses another mode. Refresh the test list.', 409);
    }
  }

  private assertComponent(expected: SkillComponent | undefined, actual: SkillComponent): void {
    if (expected && expected !== actual) {
      throw new ApplicationError('ATTEMPT_COMPONENT_MISMATCH', 'This test belongs to another skill.', 409);
    }
  }
}
