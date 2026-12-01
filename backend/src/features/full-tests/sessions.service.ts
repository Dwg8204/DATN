import { PersonalizationProgressService } from '../personalization/services/personalization-progress.service';
import { createSkillAttempt } from '../test-attempts/repositories/create-skill-attempt';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { randomUUID } from 'node:crypto';
import { EntityManager } from 'typeorm';
import { ApplicationError } from '../../common/errors/application.error';
import { AuthUser } from '../auth/types/auth-user.type';
import { TestAttemptsRepository } from '../test-attempts/repositories/test-attempts.repository';
import { TestAttemptsService } from '../test-attempts/services/test-attempts.service';
import { AttemptPurpose, SkillComponent } from '../test-attempts/types/attempt.type';
import { DEFAULT_ORDER, FullTestProgress, FullTestSnapshot, validOrder } from './full-test.policy';
import { CreateSessionDto } from './session.dto';
import { resolveSelection } from './session-selection';
import { Session, advanceSession, conflict, lockSession, persistSession } from './session-state';

type ChildState = {
  id: string;
  component: SkillComponent;
  status: string;
  started_at: Date;
  expires_at: Date | null;
  currentQuestionKey?: string;
  score: number | null;
  maxScore: number | null;
};
@Injectable()
export class FullTestSessions {
  private readonly sealed = new WeakSet<EntityManager>();
  private readonly expiryRetries = new Map<string, number>();
  private readonly logger = new Logger(FullTestSessions.name);
  constructor(
    private readonly repo: TestAttemptsRepository,
    private readonly exams: TestAttemptsService,
    @Optional() private readonly personalization?: PersonalizationProgressService,
  ) {}

  private async transaction<T>(owner: string, run: (manager: EntityManager) => Promise<T>) {
    let sealed = false;
    const result = await this.repo.dataSource.transaction(async manager => {
      const value = await run(manager);
      sealed = this.sealed.has(manager);
      return value;
    });
    if (sealed) await this.personalization?.afterLearning(owner);
    return result;
  }

  private async selection(manager: EntityManager, dto: CreateSessionDto) {
    const unavailable = (components: readonly SkillComponent[] = DEFAULT_ORDER) =>
      new ApplicationError('FULL_TEST_SELECTION_STALE', 'A selected test is no longer available.', 409, {
        components,
      });
    let set: FullTestProgress['set'] = null,
      snapshotId: string | null = null;
    let title = 'Full Test',
      order: SkillComponent[] = [...DEFAULT_ORDER];
    let requested: { component: SkillComponent; snapshotId: string }[];
    if (dto.source === 'PRESET') {
      if (!dto.setTestId || dto.testIds) throw unavailable();
      const [row] = await manager.query(
        `SELECT s.id,s.version,s.snapshot FROM tests t JOIN test_snapshots s ON s.id=t.published_snapshot_id
        WHERE t.id=$1 AND t.component='FULL_TEST' AND t.purpose=$2 AND t.status='PUBLISHED' FOR SHARE OF t`,
        [dto.setTestId, dto.purpose],
      );
      const payload: FullTestSnapshot = row?.snapshot;
      if (payload?.kind !== 'FULL_TEST' || !validOrder(payload.order) || payload.components.length !== 5)
        throw unavailable();
      set = { testId: dto.setTestId, version: row.version };
      snapshotId = row.id;
      title = payload.details.title;
      order = payload.order;
      requested = payload.components;
    } else {
      const ids = dto.testIds;
      if (
        dto.setTestId ||
        !ids ||
        Object.keys(ids).length !== 5 ||
        !order.every((skill) => isUUID(ids[skill]))
      )
        throw unavailable();
      const rows = await manager.query(
        'SELECT id,published_snapshot_id FROM tests WHERE id=ANY($1::uuid[]) ORDER BY id FOR SHARE',
        [Object.values(ids)],
      );
      requested = order.map((component) => ({
        component,
        snapshotId: rows.find((r: { id: string }) => r.id === ids[component])?.published_snapshot_id,
      }));
      const missing = requested.filter((part) => !part.snapshotId).map((part) => part.component);
      if (missing.length) throw unavailable(missing);
    }
    const {resolved: parts, unavailable: missing} = await resolveSelection(manager, requested, dto.purpose);
    if (missing.length) throw unavailable(missing);
    const components = {} as FullTestProgress['components'];
    for (const p of parts) components[p.component] = p;
    return { set, snapshotId, title, order, components };
  }

  async create(dto: CreateSessionDto, actor: AuthUser) {
    if (dto.purpose === 'EXAM' && actor.role !== 'STUDENT')
      throw new ApplicationError('FULL_TEST_EXAM_STUDENT_ONLY', 'Only students may start an exam.', 403);
    return this.transaction(actor.id, async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1)),pg_advisory_xact_lock(hashtext($2))', [
        actor.id + dto.purpose,
        dto.sessionId,
      ]);
      if (await this.repo.idExists(dto.sessionId, manager)) {
        const prior = await lockSession(manager, dto.sessionId, actor.id);
        const p = prior.progress;
        if (
          prior.purpose !== dto.purpose ||
          p.source !== dto.source ||
          (p.set?.testId ?? undefined) !== dto.setTestId ||
          (!p.set && !p.order.every((skill) => p.components[skill].testId === dto.testIds?.[skill]))
        )
          conflict('Session ID already used.');
        return this.sync(manager, prior);
      }
      const existing = await this.activeId(manager, actor.id, dto.purpose);
      if (existing) {
        const active = await this.sync(manager, await lockSession(manager, existing, actor.id));
        if (active.status === 'IN_PROGRESS') return {...active, resumed: true};
      }
      const { snapshotId, ...selection } = await this.selection(manager, dto);
      const now = await this.repo.serverTime(manager);
      const progress: FullTestProgress = {
        ...selection,
        kind: 'FULL_TEST',
        policyVersion: 'fulltest-flow-v1',
        source: dto.source,
        currentIndex: 0,
        transition: dto.purpose === 'EXAM' ? {deadline: new Date(now.getTime() + 60_000).toISOString()} : null,
        endedEarly: false,
        practiceExpiresAt:
          dto.purpose === 'PRACTICE' ? new Date(now.getTime() + 7 * 86400000).toISOString() : null,
      };
      await manager.query(
        `INSERT INTO test_attempts(id,student_id,component,scope,purpose,snapshot_id,feedback_locale,started_at)
        VALUES($1,$2,'FULL_TEST','FULL_SKILL',$3,$4,$5,$6)`,
        [dto.sessionId, actor.id, dto.purpose, snapshotId, dto.feedbackLocale ?? 'vi', now],
      );
      await manager.query('INSERT INTO attempt_progress(attempt_id,progress) VALUES($1,$2)', [
        dto.sessionId,
        progress,
      ]);
      return this.sync(manager, await lockSession(manager, dto.sessionId, actor.id));
    });
  }

  private async activeId(
    manager: EntityManager,
    owner: string,
    purpose: AttemptPurpose,
  ): Promise<string | undefined> {
    const [row] = await manager.query(
      "SELECT id FROM test_attempts WHERE student_id=$1 AND purpose=$2 AND component='FULL_TEST' AND status='IN_PROGRESS'",
      [owner, purpose],
    );
    return row?.id;
  }
  async active(owner: string, purpose: AttemptPurpose) {
    const id = await this.activeId(this.repo.dataSource.manager, owner, purpose);
    if (!id) return null;
    const session = await this.read(owner, id);
    return session.status === 'IN_PROGRESS' ? session : null;
  }

  private children(manager: EntityManager, id: string): Promise<ChildState[]> {
    return manager.query(
      `SELECT a.id,a.component,a.status,a.started_at,a.expires_at,
        CASE WHEN a.purpose='PRACTICE' AND a.status='SUBMITTED' THEN a.score END AS score,
        CASE WHEN a.purpose='PRACTICE' AND a.status='SUBMITTED' THEN a.max_score END AS "maxScore",
        p.progress->>'currentQuestionKey' AS "currentQuestionKey"
       FROM test_attempts a LEFT JOIN attempt_progress p ON p.attempt_id=a.id WHERE a.full_test_attempt_id=$1 ORDER BY a.started_at,a.id`,
      [id],
    );
  }
  private async open(manager: EntityManager, session: Session, skill: SkillComponent, start: Date) {
    const id = randomUUID();
    await createSkillAttempt(manager, {
      id,
      studentId: session.student_id,
      snapshotId: session.progress.components[skill].snapshotId,
      component: skill,
      purpose: session.purpose,
      scope: 'FULL_SKILL',
      partNumber: null,
      feedbackLocale: session.feedback_locale,
      parentId: session.id,
      durationMinutes: session.progress.components[skill].durationMinutes,
      startedAt: start,
    });
    session.progress.transition = null;
    await persistSession(manager, session);
    return id;
  }
  private async seal(manager: EntityManager, session: Session, child: ChildState, at: Date) {
    const progress = await this.repo.progress(child.id, manager, true);
    const attempt = await this.repo.lockAttempt(child.id, session.student_id, manager);
    if (!attempt || !progress) throw new Error('Missing active exam attempt');
    await this.exams.sealSaved(manager, attempt, progress, at);
    this.sealed.add(manager);
  }
  private async abandon(manager: EntityManager, session: Session) {
    await manager.query(
      "UPDATE test_attempts SET status='ABANDONED',updated_at=clock_timestamp() WHERE full_test_attempt_id=$1 AND status='IN_PROGRESS'",
      [session.id],
    );
    session.status = 'ABANDONED';
    session.progress.endedEarly = true;
    session.progress.endedAt = (await this.repo.serverTime(manager)).toISOString();
    session.progress.transition = null;
    await persistSession(manager, session);
  }
  private async sync(manager: EntityManager, session: Session) {
    const now = await this.repo.serverTime(manager);
    let children = await this.children(manager, session.id);
    if (
      session.status === 'IN_PROGRESS' &&
      session.progress.practiceExpiresAt &&
      Date.parse(session.progress.practiceExpiresAt) <= now.getTime()
    )
      await this.abandon(manager, session);
    while (session.status === 'IN_PROGRESS' && session.purpose === 'EXAM') {
      const active = children.find((c) => c.status === 'IN_PROGRESS');
      if (active?.expires_at && active.expires_at <= now) {
        await this.seal(manager, session, active, active.expires_at);
        await advanceSession(manager, session, active.component, active.expires_at);
      } else if (
        !active &&
        session.progress.transition &&
        Date.parse(session.progress.transition.deadline) <= now.getTime()
      ) {
        await this.open(
          manager,
          session,
          session.progress.order[session.progress.currentIndex],
          new Date(session.progress.transition.deadline),
        );
      } else break;
      children = await this.children(manager, session.id);
    }
    return {
      sessionId: session.id,
      purpose: session.purpose,
      status: session.status,
      revision: session.revision,
      serverTime: now,
      progress: session.progress,
      children: session.status === 'ABANDONED' ? await this.children(manager, session.id) : children,
    };
  }
  read(owner: string, id: string) {
    return this.transaction(owner, async (manager) =>
      this.sync(manager, await lockSession(manager, id, owner)),
    );
  }
  async start(owner: string, id: string, skill: SkillComponent, revision: number) {
    const outcome = await this.transaction(owner, async (manager) => {
      const session = await lockSession(manager, id, owner),
        state = await this.sync(manager, session);
      const existing = state.children.find((c) => c.component === skill);
      if (existing) return { attemptId: existing.id, session: state };
      if (
        session.status !== 'IN_PROGRESS' ||
        revision !== session.revision ||
        (session.purpose === 'EXAM' && session.progress.order[session.progress.currentIndex] !== skill)
      )
        return null;
      const attemptId = await this.open(manager, session, skill, state.serverTime);
      return { attemptId, session: await this.sync(manager, session) };
    });
    return outcome ?? conflict('Reload the current section before starting.');
  }
  async finish(owner: string, id: string, revision: number) {
    const outcome = await this.transaction(owner, async (manager) => {
      const session = await lockSession(manager, id, owner),
        state = await this.sync(manager, session);
      if (session.status !== 'IN_PROGRESS') return state;
      if (revision !== session.revision) return null;
      const active = state.children.find((c) => c.status === 'IN_PROGRESS');
      if (session.purpose === 'EXAM' && active) {
        await this.seal(manager, session, active, state.serverTime);
        await advanceSession(manager, session, active.component, state.serverTime);
      }
      if (session.status === 'IN_PROGRESS') await this.abandon(manager, session);
      return this.sync(manager, session);
    });
    return outcome ?? conflict('Reload the session before ending it.');
  }
  async expireDue() {
    for (const [id, until] of this.expiryRetries) if (until <= Date.now()) this.expiryRetries.delete(id);
    const rows = await this.repo.dataSource
      .query(`SELECT a.id,a.student_id FROM test_attempts a JOIN attempt_progress p ON p.attempt_id=a.id
      WHERE a.component='FULL_TEST' AND a.status='IN_PROGRESS' AND NOT(a.id=ANY($1::uuid[])) AND (
        (p.progress->>'practiceExpiresAt')::timestamptz<=now() OR (p.progress#>>'{transition,deadline}')::timestamptz<=now()
        OR EXISTS(SELECT FROM test_attempts c WHERE c.full_test_attempt_id=a.id AND c.status='IN_PROGRESS' AND c.expires_at<=now()))
      ORDER BY a.started_at LIMIT 25`, [[...this.expiryRetries.keys()]]);
    for (const row of rows) {
      try {
        await this.read(row.student_id, row.id);
      } catch (error) {
        this.expiryRetries.set(row.id, Date.now() + 60_000);
        this.logger.error(
          'Could not reconcile Full Test ' + row.id,
          error instanceof Error ? error.stack : undefined,
        );
      }
    }
  }
}
