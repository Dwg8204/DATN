import {
  FullTestEligibilityPolicy,
  standaloneEligibilityPolicy,
} from '../policies/full-test-eligibility.policy';
import {
  FullTestSessionsRepository,
  ChildAttemptState,
} from '../repositories/full-test-sessions.repository';
import {
  FULL_TEST_COMPONENT_COUNT,
  TRANSITION_SECONDS,
  PRACTICE_EXPIRY_DAYS,
} from '../full-test.constants';
import { PersonalizationProgressService } from '../../personalization/services/personalization-progress.service';
import { createSkillAttempt } from '../../test-attempts/repositories/create-skill-attempt';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { randomUUID } from 'node:crypto';
import { EntityManager } from 'typeorm';
import { ApplicationError } from '../../../common/errors/application.error';
import { AuthUser } from '../../auth/types/auth-user.type';
import { TestAttemptsRepository } from '../../test-attempts/repositories/test-attempts.repository';
import { TestAttemptsService } from '../../test-attempts/services/test-attempts.service';
import {
  AttemptPurpose,
  SkillComponent,
} from '../../test-attempts/types/attempt.type';
import {
  DEFAULT_ORDER,
  FullTestProgress,
  FullTestSnapshot,
  validOrder,
} from '../full-test.policy';
import { CreateSessionDto } from '../dto/session.dto';
import { resolveSelection } from '../repositories/session-selection';
import {
  Session,
  advanceSession,
  conflict,
  lockSession,
  persistSession,
} from '../repositories/full-test-sessions.repository';

@Injectable()
export class FullTestSessionsService {
  private readonly sealed = new WeakSet<EntityManager>();
  private readonly expiryRetries = new Map<string, number>();
  private readonly logger = new Logger(FullTestSessionsService.name);
  constructor(
    private readonly repo: TestAttemptsRepository,
    private readonly exams: TestAttemptsService,
    @Optional()
    private readonly personalization?: PersonalizationProgressService,
    private readonly eligibility: FullTestEligibilityPolicy = standaloneEligibilityPolicy(),
  ) {}

  private async transaction<T>(
    owner: string,
    run: (manager: EntityManager) => Promise<T>,
  ) {
    let sealed = false;
    const result = await this.repo.dataSource.transaction(async (manager) => {
      const value = await run(manager);
      sealed = this.sealed.has(manager);
      return value;
    });
    if (sealed) await this.personalization?.afterLearning(owner);
    return result;
  }

  private async selection(manager: EntityManager, dto: CreateSessionDto) {
    const unavailable = (
      components: readonly SkillComponent[] = DEFAULT_ORDER,
    ) =>
      ApplicationError.withDetails(
        'FULL_TEST_SELECTION_STALE',
        'A selected test is no longer available.',
        409,
        {
          components,
        },
      );
    let set: FullTestProgress['set'] = null,
      snapshotId: string | null = null;
    let title = 'Full Test',
      order: SkillComponent[] = [...DEFAULT_ORDER];
    let requested: { component: SkillComponent; snapshotId: string }[];
    if (dto.source === 'PRESET') {
      if (!dto.setTestId || dto.testIds) throw unavailable();
      const [row] = await FullTestSessionsRepository.lockPublishedSet(
        manager,
        dto.setTestId,
        dto.purpose,
      );
      const payload: FullTestSnapshot = row?.snapshot;
      if (
        payload?.kind !== 'FULL_TEST' ||
        !validOrder(payload.order) ||
        payload.components.length !== FULL_TEST_COMPONENT_COUNT
      )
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
        Object.keys(ids).length !== FULL_TEST_COMPONENT_COUNT ||
        !order.every((skill) => isUUID(ids[skill]))
      )
        throw unavailable();
      const rows = await FullTestSessionsRepository.lockPublishedSkills(
        manager,
        Object.values(ids),
      );
      requested = order.map((component) => ({
        component,
        snapshotId: rows.find((r: { id: string }) => r.id === ids[component])
          ?.published_snapshot_id,
      }));
      const missing = requested
        .filter((part) => !part.snapshotId)
        .map((part) => part.component);
      if (missing.length) throw unavailable(missing);
    }
    const { resolved: parts, unavailable: missing } = await resolveSelection(
      manager,
      requested,
      dto.purpose,
      this.eligibility,
    );
    if (missing.length) throw unavailable(missing);
    const components = {} as FullTestProgress['components'];
    for (const p of parts) components[p.component] = p;
    return { set, snapshotId, title, order, components };
  }

  async create(dto: CreateSessionDto, actor: AuthUser) {
    if (dto.purpose === 'EXAM' && actor.role !== 'STUDENT')
      throw new ApplicationError(
        'FULL_TEST_EXAM_STUDENT_ONLY',
        'Only students may start an exam.',
        403,
      );
    return this.transaction(actor.id, async (manager) => {
      await FullTestSessionsRepository.lockCreation(
        manager,
        actor.id + dto.purpose,
        dto.sessionId,
      );
      if (await this.repo.idExists(dto.sessionId, manager)) {
        const prior = await lockSession(manager, dto.sessionId, actor.id);
        const p = prior.progress;
        if (
          prior.purpose !== dto.purpose ||
          p.source !== dto.source ||
          (p.set?.testId ?? undefined) !== dto.setTestId ||
          (!p.set &&
            !p.order.every(
              (skill) => p.components[skill].testId === dto.testIds?.[skill],
            ))
        )
          conflict('Session ID already used.');
        return this.sync(manager, prior);
      }
      const existing = await FullTestSessionsRepository.activeId(
        manager,
        actor.id,
        dto.purpose,
      );
      if (existing) {
        const active = await this.sync(
          manager,
          await lockSession(manager, existing, actor.id),
        );
        if (active.status === 'IN_PROGRESS')
          return { ...active, resumed: true };
      }
      const { snapshotId, ...selection } = await this.selection(manager, dto);
      const now = await this.repo.serverTime(manager);
      const progress: FullTestProgress = {
        ...selection,
        kind: 'FULL_TEST',
        policyVersion: 'fulltest-flow-v1',
        source: dto.source,
        currentIndex: 0,
        transition:
          dto.purpose === 'EXAM'
            ? {
                deadline: new Date(
                  now.getTime() + TRANSITION_SECONDS * 1000,
                ).toISOString(),
              }
            : null,
        endedEarly: false,
        practiceExpiresAt:
          dto.purpose === 'PRACTICE'
            ? new Date(
                now.getTime() + PRACTICE_EXPIRY_DAYS * 86400000,
              ).toISOString()
            : null,
      };
      await FullTestSessionsRepository.insertSession(
        manager,
        dto.sessionId,
        actor.id,
        dto.purpose,
        snapshotId,
        dto.feedbackLocale ?? 'vi',
        now,
      );
      await FullTestSessionsRepository.insertProgress(
        manager,
        dto.sessionId,
        progress,
      );
      return this.sync(
        manager,
        await lockSession(manager, dto.sessionId, actor.id),
      );
    });
  }

  async active(owner: string, purpose: AttemptPurpose) {
    const id = await FullTestSessionsRepository.activeId(
      this.repo.dataSource.manager,
      owner,
      purpose,
    );
    if (!id) return null;
    const session = await this.read(owner, id);
    return session.status === 'IN_PROGRESS' ? session : null;
  }

  private async open(
    manager: EntityManager,
    session: Session,
    skill: SkillComponent,
    start: Date,
  ) {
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
  private async seal(
    manager: EntityManager,
    session: Session,
    child: ChildAttemptState,
    at: Date,
  ) {
    const progress = await this.repo.progress(child.id, manager, true);
    const attempt = await this.repo.lockAttempt(
      child.id,
      session.student_id,
      manager,
    );
    if (!attempt || !progress) throw new Error('Missing active exam attempt');
    await this.exams.sealSaved(manager, attempt, progress, at);
    this.sealed.add(manager);
  }
  private async abandon(manager: EntityManager, session: Session) {
    await FullTestSessionsRepository.abandonOpenChildren(manager, session.id);
    session.status = 'ABANDONED';
    session.progress.endedEarly = true;
    session.progress.endedAt = (
      await this.repo.serverTime(manager)
    ).toISOString();
    session.progress.transition = null;
    await persistSession(manager, session);
  }
  private async sync(manager: EntityManager, session: Session) {
    const now = await this.repo.serverTime(manager);
    let children = await FullTestSessionsRepository.children(
      manager,
      session.id,
    );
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
        await advanceSession(
          manager,
          session,
          active.component,
          active.expires_at,
        );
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
      children = await FullTestSessionsRepository.children(manager, session.id);
    }
    return {
      sessionId: session.id,
      purpose: session.purpose,
      status: session.status,
      revision: session.revision,
      serverTime: now,
      progress: session.progress,
      children:
        session.status === 'ABANDONED'
          ? await FullTestSessionsRepository.children(manager, session.id)
          : children,
    };
  }
  read(owner: string, id: string) {
    return this.transaction(owner, async (manager) =>
      this.sync(manager, await lockSession(manager, id, owner)),
    );
  }
  async start(
    owner: string,
    id: string,
    skill: SkillComponent,
    revision: number,
  ) {
    const outcome = await this.transaction(owner, async (manager) => {
      const session = await lockSession(manager, id, owner),
        state = await this.sync(manager, session);
      if (session.purpose === 'PRACTICE' && session.status !== 'IN_PROGRESS')
        return null;
      const existing = state.children.find((c) => c.component === skill);
      if (existing) return { attemptId: existing.id, session: state };
      if (
        session.status !== 'IN_PROGRESS' ||
        revision !== session.revision ||
        (session.purpose === 'EXAM' &&
          session.progress.order[session.progress.currentIndex] !== skill)
      )
        return null;
      const attemptId = await this.open(
        manager,
        session,
        skill,
        state.serverTime,
      );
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
        await advanceSession(
          manager,
          session,
          active.component,
          state.serverTime,
        );
      }
      if (session.status === 'IN_PROGRESS')
        await this.abandon(manager, session);
      return this.sync(manager, session);
    });
    return outcome ?? conflict('Reload the session before ending it.');
  }
  async expireDue() {
    for (const [id, until] of this.expiryRetries)
      if (until <= Date.now()) this.expiryRetries.delete(id);
    const rows = await FullTestSessionsRepository.dueSessions(
      this.repo.dataSource.manager,
      [...this.expiryRetries.keys()],
    );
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
