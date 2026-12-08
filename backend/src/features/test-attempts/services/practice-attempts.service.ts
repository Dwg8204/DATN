import { cyclePolicy, dynamicEnabled } from '../../../config/personalization-dynamic';
import { activeCheckpoint } from '../../personalization/policies/checkpoint-access';
import { presentHistoryRows } from './history-rows';
import { attemptMetadata } from '../../full-tests/attempt-metadata';
import { createSkillAttempt } from '../repositories/create-skill-attempt';
import { advanceSession, lockSession, requireOpen } from '../../full-tests/repositories/full-test-sessions.repository';
import { PersonalizationProgressService } from '../../personalization/services/personalization-progress.service';
import { presentSpeakingResult } from '../assessments/speaking-result-policy';
import { SpeakingAiConfig } from './speaking-ai-config.service';
import { Injectable, Optional } from '@nestjs/common';
import { WritingAssessmentCoordinator } from '../../writing-assessment/services/writing-assessment-coordinator.service';
import { EntityManager } from 'typeorm';
import { writingPart, writingSummary } from '../../writing-assessment/services/writing-result-presenter.service';
import { ApplicationError } from '../../../common/errors/application.error';
import { paginate } from '../../../common/pagination/pagination.dto';
import { AuthUser } from '../../auth/types/auth-user.type';
import { AssessmentPaperFactory } from '../assessments/assessment-paper.factory';
import { applyAnswerChanges } from '../assessments/answer-policy';
import { presentAssessmentResult } from '../assessments/result-presentation';
import { ObjectiveGraderService } from '../assessments/objective-grader.service';
import { estimateCefr } from '../policies/exam-cefr.policy';
import { AttemptHistoryQueryDto } from '../dto/attempt.dto';
import { CompletePracticeAttemptDto, StartPracticeAttemptDto } from '../dto/practice-attempt.dto';
import { TestAttemptsRepository } from '../repositories/test-attempts.repository';
import { Answers, AssessmentPaper, AssessmentResult, AttemptRow, LockedAttemptRow, SkillComponent } from '../types/attempt.type';
import { readingCefrEstimate } from '../policies/reading-cefr.policy';

const COMPONENTS: SkillComponent[] = ['GRAMMAR_VOCAB', 'READING', 'LISTENING', 'WRITING', 'SPEAKING'];

@Injectable()
export class PracticeAttemptsService {
  constructor(
    private readonly repository: TestAttemptsRepository,
    private readonly papers: AssessmentPaperFactory,
    private readonly grader: ObjectiveGraderService,
    @Optional() private readonly writing?: WritingAssessmentCoordinator,
    @Optional() private readonly speaking?: SpeakingAiConfig,
    @Optional() private readonly personalization?: PersonalizationProgressService,
  ) {}

  async start(dto: StartPracticeAttemptDto, actor: AuthUser) {
    const attempt = await this.repository.dataSource.transaction(async manager => {
      // Serialize starts for the same learner and test. This keeps a double-click
      // from creating two independent, non-resumable practice sessions.
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))', [actor.id, dto.testId]);
      const existing = await this.repository.find(dto.attemptId, actor.id, manager);
      if (existing) {
        if (existing.full_test_attempt_id || existing.test_id !== dto.testId || existing.purpose !== 'PRACTICE') this.conflict('This attempt ID is already in use.');
        return existing;
      }
      if(dynamicEnabled() && dto.checkpointItemId){
        const [item]=await manager.query(`SELECT i.id FROM study_plan_items i JOIN study_plans p ON p.id=i.plan_id
          JOIN learning_goals g ON g.id=p.goal_id WHERE i.id=$1 AND p.user_id=$2 AND i.test_id=$3 AND i.reason='CHECKPOINT'
          AND i.completed_at IS NULL AND p.measurement IS NULL AND (now() AT TIME ZONE g.timezone)::date BETWEEN i.scheduled_on AND p.ends_on+$4::int FOR UPDATE OF i`,
          [dto.checkpointItemId,actor.id,dto.testId,cyclePolicy.checkpoint.makeupThroughNextWeekDay]);
        if(!item)throw new ApplicationError('CHECKPOINT_UNAVAILABLE','Bài kiểm tra tuần chưa mở, đã nộp hoặc đã hết hạn làm bù.',409);
      }
      if (await this.repository.idExists(dto.attemptId, manager)) this.conflict('This attempt ID is already in use.');
      // Practice has no resume contract. Starting the same exercise again removes
      // its unfinished predecessor while completed history remains immutable.
      await manager.query(
        `DELETE FROM test_attempts a USING test_snapshots s
         WHERE a.snapshot_id=s.id AND a.student_id=$1 AND s.test_id=$2
           AND a.full_test_attempt_id IS NULL AND a.component<>'FULL_TEST' AND a.purpose='PRACTICE' AND a.status='IN_PROGRESS'`,
        [actor.id, dto.testId],
      );
      // Bound abandoned data from hard-closes where the browser could not call
      // the explicit abandon endpoint.
      await manager.query(
        `DELETE FROM test_attempts WHERE component<>'FULL_TEST' AND full_test_attempt_id IS NULL AND student_id=$1 AND purpose='PRACTICE' AND status='IN_PROGRESS'
         AND started_at < clock_timestamp() - interval '24 hours'`, [actor.id],
      );
      const test = await this.repository.published(dto.testId, manager);
      if (!test || test.purpose !== 'PRACTICE') {
        throw new ApplicationError('PRACTICE_NOT_AVAILABLE', 'This practice test is unavailable.', 404);
      }
      const paper = await this.papers.getOrBuild(test.snapshot_id, test.component,
        () => this.repository.snapshot(test.snapshot_id, manager));
      if (dto.mode && dto.mode !== paper.mode) {
        throw new ApplicationError('PRACTICE_MODE_MISMATCH', 'The published practice mode has changed. Refresh the list.', 409);
      }
      const scope = paper.mode === 'full' ? 'FULL_SKILL' : 'PART';
      const partNumber = scope === 'PART' ? Number(paper.mode.slice(4)) : null;
      await createSkillAttempt(manager,{id:dto.attemptId, studentId:actor.id, snapshotId:test.snapshot_id, component:test.component,
        purpose:'PRACTICE',scope,partNumber,feedbackLocale:dto.feedbackLocale ?? 'vi'});
      const created = await this.repository.find(dto.attemptId, actor.id, manager);
      if (!created) throw new Error('New practice attempt was not found.');
      return created;
    });
    return this.present(attempt);
  }

  async get(attemptId: string, actor: AuthUser) {
    return this.present(await this.owned(attemptId, actor));
  }

  async reveal(attemptId: string, key: string, actor: AuthUser) {
    const attempt = await this.owned(attemptId, actor);
    if (attempt.status !== 'IN_PROGRESS') this.conflict('Only an active practice attempt can reveal answers.');
    const paper = await this.paper(attempt);
    if(dynamicEnabled() && await activeCheckpoint(this.repository.dataSource.manager,actor.id,attemptId)) throw new ApplicationError('CHECKPOINT_ASSISTANCE_LOCKED','Bạn có thể xem đáp án sau khi nộp bài kiểm tra tuần.',403);
    const item = paper.items.find(candidate => candidate.key === key);
    if (!item) throw new ApplicationError('PRACTICE_UNKNOWN_QUESTION', 'This question does not belong to the practice test.', 422);
    return {
      attemptId,
      key,
      correctAnswer: item.correctOptionId ?? null,
      explanation: item.explanation ?? null,
      sampleAnswer: item.sampleAnswer ?? null,
    };
  }

  async complete(attemptId: string, dto: CompletePracticeAttemptDto, actor: AuthUser) {
    const metadata = await this.repository.metadata(attemptId, actor.id);
    if (!metadata) this.notFound();
    if (metadata.purpose !== 'PRACTICE') this.conflict('This attempt belongs to the exam flow.');
    const paper = await this.papers.getOrBuild(metadata.snapshot_id, metadata.component,
      () => this.repository.snapshot(metadata.snapshot_id));
    const answers = applyAnswerChanges({}, dto.answers, paper.items);
    const knownKeys = new Set(paper.items.map(item => item.key));
    const revealedKeys = [...new Set(dto.revealedKeys)].filter(key => knownKeys.has(key));

    const response = await this.repository.dataSource.transaction(async manager => {
      const parent = metadata.full_test_attempt_id ? await lockSession(manager,metadata.full_test_attempt_id,actor.id) : null;
      const attempt = await this.repository.lockAttempt(attemptId, actor.id, manager);
      if (!attempt) this.notFound();
      if (attempt.purpose !== 'PRACTICE') this.conflict('This attempt belongs to the exam flow.');
      if (attempt.status === 'SUBMITTED') {
        const progress = await this.repository.progress(attemptId, manager);
        return this.summary(attempt, progress?.answers, paper, manager);
      }
      if (attempt.status !== 'IN_PROGRESS') this.conflict('This practice attempt is no longer active.');
      if(parent) requireOpen(parent,attempt.component,await this.repository.serverTime(manager));
      const graded = this.grader.grade(paper.items, answers, metadata.component);
      const result: AssessmentResult = {
        ...graded,
        method: graded.method === 'PENDING_AI' && attempt.component !== 'SPEAKING' &&
          !(attempt.component === 'WRITING' && this.writing?.enabled) ? 'UNASSESSED' : graded.method,
        assistance: { revealedKeys },
      };
      await manager.query(
        `INSERT INTO attempt_progress(attempt_id,answers,progress,revision,saved_at,sealed_at)
         VALUES($1,$2::jsonb,'{}'::jsonb,0,clock_timestamp(),clock_timestamp())`,
        [attemptId, JSON.stringify(answers)],
      );
      const cefr = metadata.component === 'SPEAKING' && result.score != null && result.maxScore != null
        ? estimateCefr(metadata.component, result.score, result.maxScore) : null;
      if (attempt.component === 'WRITING' && dto.feedbackLocale) {
        await manager.query('UPDATE test_attempts SET feedback_locale=$2 WHERE id=$1 AND component=\'WRITING\'', [attemptId, dto.feedbackLocale]);
      }
      let completed = await this.repository.complete(manager, attemptId, result, undefined, cefr);
      if (this.writing && attempt.component === 'WRITING') completed = await this.writing.enqueue(manager, completed);
      if(parent) await advanceSession(manager,parent,completed.component,new Date(completed.submitted_at!));
      return this.summary(completed, answers, paper, manager);
    });
    await this.personalization?.afterLearning(actor.id);
    return response;
  }

  async abandon(attemptId: string, actor: AuthUser) {
    return this.repository.dataSource.transaction(async manager => {
      const attempt = await this.repository.lockAttempt(attemptId, actor.id, manager);
      if (!attempt) this.notFound();
      if (attempt.purpose !== 'PRACTICE') this.conflict('This attempt belongs to the exam flow.');
      if (attempt.full_test_attempt_id) this.conflict('This attempt belongs to a Full Test session.');
      if (attempt.status === 'SUBMITTED') return this.summary(attempt, undefined, undefined, manager);
      if (attempt.status === 'IN_PROGRESS') {
        await manager.query(
          `DELETE FROM test_attempts WHERE id=$1 AND full_test_attempt_id IS NULL AND component<>'FULL_TEST' AND purpose='PRACTICE' AND status='IN_PROGRESS'`, [attemptId],
        );
      }
      return { attemptId, status: 'ABANDONED' };
    });
  }

  async result(attemptId: string, actor: AuthUser) {
    const attempt = await this.ownedSummary(attemptId, actor);
    if (attempt.status !== 'SUBMITTED') {
      throw new ApplicationError('PRACTICE_NOT_COMPLETED', 'Complete this practice test before viewing its result.', 409);
    }
    const progress = await this.repository.progress(attemptId);
    const paper = attempt.component === 'READING' ? await this.paper(attempt) : undefined;
    return {...await this.summary(attempt, progress?.answers, paper), fullTest: attempt.full_test_attempt_id ? await attemptMetadata(this.repository.dataSource.manager, attempt.full_test_attempt_id, attempt.component) : null};
  }

  async details(attemptId: string, partNumber: number, actor: AuthUser) {
    const attempt = await this.owned(attemptId, actor);
    if (attempt.status !== 'SUBMITTED' || !attempt.result) {
      throw new ApplicationError('PRACTICE_NOT_COMPLETED', 'Complete this practice test before viewing its answers.', 409);
    }
    const [paper, progress] = await Promise.all([this.paper(attempt), this.repository.progress(attemptId)]);
    if (!progress) this.notFound();
    const items = paper.items.filter(item => item.partNumber === partNumber);
    if (!items.length) throw new ApplicationError('PRACTICE_PART_NOT_FOUND', 'This part does not belong to the practice test.', 404);
    const result = this.assessmentResult(attempt.result);
    const outcomes = new Map(result.items.map(outcome => [outcome.key, outcome]));
    const revealed = new Set(result.assistance?.revealedKeys ?? []);
    return {
      attemptId, purpose: 'PRACTICE', component: attempt.component, partNumber,
      paper: paper.parts[String(partNumber)],
      ...(attempt.component === 'WRITING' ? { writing: writingPart(result, attempt.component, partNumber, attempt.assessment_revision) } : {}),
      items: items.map(item => ({
        key: item.key,
        selectedAnswer: progress.answers[item.key] ?? null,
        correctAnswer: item.correctOptionId ?? null,
        explanation: item.explanation ?? null,
        sampleAnswer: item.sampleAnswer ?? null,
        revealed: revealed.has(item.key),
        outcome: outcomes.get(item.key) ?? null,
        assessment: outcomes.get(item.key)?.assessment ?? null,
      })),
    };
  }

  async history(query: AttemptHistoryQueryDto, actor: AuthUser) {
    if (query.component && query.component !== 'FULL_TEST' && !COMPONENTS.includes(query.component as SkillComponent)) {
      throw new ApplicationError('ATTEMPT_INVALID_COMPONENT', 'Choose a valid skill.', 400);
    }
    const found = await this.repository.history({...query, studentId:actor.id, purpose:'PRACTICE'});
    return { ...paginate(presentHistoryRows(found.rows), found.total, query), skillTotal: found.skillTotal };
  }

  async states(rawTestIds: string, actor: AuthUser) {
    const ids = this.testIds(rawTestIds);
    return { data: presentHistoryRows(await this.repository.states(actor.id, ids, 'PRACTICE')) };
  }

  private async present(attempt: AttemptRow) {
    const paper = await this.paper(attempt);
    return {
      ...(dynamicEnabled() && await activeCheckpoint(this.repository.dataSource.manager,attempt.student_id,attempt.id) && { checkpoint:true }),
      attemptId: attempt.id, fullTest: attempt.full_test_attempt_id ? await attemptMetadata(this.repository.dataSource.manager, attempt.full_test_attempt_id, attempt.component) : null, testId: attempt.test_id, snapshotVersion: attempt.version,
      component: attempt.component, purpose: 'PRACTICE', scope: attempt.scope, partNumber: attempt.part_number,
      status: attempt.status, gradingStatus: attempt.grading_status, startedAt: attempt.started_at,
      expiresAt: null, canAnswer: attempt.status === 'IN_PROGRESS', answers: {}, progress: {},
      paper: this.safePaper(paper),
    };
  }

  private safePaper(paper: AssessmentPaper) {
    return { component: paper.component, title: paper.title, mode: paper.mode, parts: paper.parts,
      items: paper.items.map(({ key, partNumber, kind, optionIds, maxCharacters }) =>
        ({ key, partNumber, kind, optionIds, ...(maxCharacters ? { maxCharacters } : {}) })) };
  }

  async retryWriting(attemptId: string, actor: AuthUser) {
    if (!this.writing) throw new ApplicationError('WRITING_AI_DISABLED', 'Writing assessment is not enabled.', 503);
    return this.writing.retry(attemptId, actor.id, 'PRACTICE');
  }

  private async summary(attempt: LockedAttemptRow, answers?: Answers, paper?: AssessmentPaper, manager?: EntityManager) {
    const cefrEstimate = readingCefrEstimate(attempt);
    const presented = presentSpeakingResult(
      attempt.result ? presentAssessmentResult(this.assessmentResult(attempt.result), answers, paper) : null, attempt,
    );
    return {
      attemptId: attempt.id, testId: attempt.test_id ?? null, title: attempt.test_title ?? null,
      purpose: 'PRACTICE', component: attempt.component, scope: attempt.scope, partNumber: attempt.part_number,
      assessmentRevision: attempt.assessment_revision,
      status: attempt.status, gradingStatus: attempt.grading_status,
      score: attempt.score == null ? null : Number(attempt.score),
      maxScore: attempt.max_score == null ? null : Number(attempt.max_score),
      estimatedCefr: attempt.component === 'READING' ? cefrEstimate?.level ?? null
        : (attempt.component === 'SPEAKING' || attempt.component === 'WRITING') && attempt.scope === 'FULL_SKILL' ? attempt.estimated_cefr : null,
      ...(attempt.component === 'READING' ? { cefrEstimate } : {}),
      ...(attempt.component === 'WRITING' && this.writing ? { assessment: await this.writing.status(attempt, manager) } : {}),
      ...(attempt.component === 'SPEAKING' && this.speaking ? { assessment: { enabled: this.speaking.enabled,
        ...await this.repository.speakingAssessmentStatus(attempt.id, manager) } } : {}),
      result: writingSummary(presented, attempt.component),
      submittedAt: attempt.submitted_at,
      completedAt: attempt.completed_at, startedAt: attempt.started_at, expiresAt: null,
    };
  }

  private async paper(attempt: Pick<AttemptRow, 'snapshot_id' | 'component'>) {
    return this.papers.getOrBuild(attempt.snapshot_id, attempt.component,
      () => this.repository.snapshot(attempt.snapshot_id));
  }

  private async owned(id: string, actor: AuthUser) {
    const attempt = await this.repository.find(id, actor.id);
    if (!attempt) this.notFound();
    if (attempt.purpose !== 'PRACTICE') this.conflict('This attempt belongs to the exam flow.');
    if (attempt.full_test_attempt_id && attempt.status === 'IN_PROGRESS') {
      await this.repository.dataSource.transaction(async manager => {
        const session = await lockSession(manager,attempt.full_test_attempt_id!,actor.id);
        requireOpen(session,attempt.component,await this.repository.serverTime(manager));
      });
    }
    return attempt;
  }

  private async ownedSummary(id: string, actor: AuthUser) {
    const attempt = await this.repository.findSummary(id, actor.id);
    if (!attempt) this.notFound();
    if (attempt.purpose !== 'PRACTICE') this.conflict('This attempt belongs to the exam flow.');
    return attempt;
  }

  private testIds(raw: string): string[] {
    const ids = [...new Set(raw.split(',').map(id => id.trim()).filter(Boolean))];
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!ids.length || ids.length > 100 || ids.some(id => !uuid.test(id))) {
      throw new ApplicationError('ATTEMPT_INVALID_TEST_IDS', 'Choose between 1 and 100 valid tests.', 400);
    }
    return ids;
  }

  private assessmentResult(value: AssessmentResult | Record<string, unknown>): AssessmentResult {
    if (!Array.isArray((value as Partial<AssessmentResult>).items)) {
      throw new ApplicationError('PRACTICE_RESULT_INVALID', 'The saved practice result is invalid.', 500);
    }
    return value as AssessmentResult;
  }

  private notFound(): never { throw new ApplicationError('PRACTICE_ATTEMPT_NOT_FOUND', 'Practice attempt not found.', 404); }
  private conflict(message: string): never { throw new ApplicationError('PRACTICE_ATTEMPT_CONFLICT', message, 409); }
}
