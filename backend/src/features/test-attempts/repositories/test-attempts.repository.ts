import { childResultVisible } from '../../full-tests/result-visibility';
import { readingCefrEstimate } from '../policies/reading-cefr.policy';
import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { firstMutationRow } from '../../../common/database/mutation-result';
import { ApplicationError } from '../../../common/errors/application.error';
import { Answers, AssessmentResult, AttemptMetadata, AttemptPurpose, AttemptRow, LockedAttemptRow, ProgressRow, SavedProgressRow, SkillComponent } from '../types/attempt.type';

type PublishedTest = {
  id: string; component: SkillComponent;
  purpose: AttemptPurpose; scope: 'PART' | 'FULL_SKILL'; part_number: number | null;
  snapshot_id: string; version: number; schema_version: number;
};

export type DashboardAttemptRow = {
  component: SkillComponent;
  submittedAt: Date;
  score: number | null;
  maxScore: number | null;
  estimatedCefr: string | null;
  result: Pick<AssessmentResult, 'method' | 'parts'> | null;
};

@Injectable()
export class TestAttemptsRepository {
  constructor(readonly dataSource: DataSource) {}

  async speakingAssessmentStatus(attemptId: string, manager?: EntityManager) {
    const rows = await (manager ?? this.dataSource).query(`SELECT status,error_code,failures,next_run_at
      FROM speaking_grading_jobs WHERE attempt_id=$1`, [attemptId]);
    const job = rows[0];
    return {
      errorCode: job?.error_code ?? null,
      nextRetryAt: job?.status === 'QUEUED' ? job.next_run_at : null,
      attempts: job?.failures ?? 0,
    };
  }

  async published(testId: string, manager: EntityManager): Promise<PublishedTest | null> {
    const rows = await manager.query<PublishedTest[]>(
      `SELECT t.id,t.component,t.purpose,t.scope,t.part_number,ts.id AS snapshot_id,ts.version,ts.schema_version
       FROM tests t JOIN test_snapshots ts ON ts.id=t.published_snapshot_id
       WHERE t.id=$1 AND t.component<>'FULL_TEST' AND t.status='PUBLISHED' AND t.archived_at IS NULL`, [testId]);
    return rows[0] ?? null;
  }

  async find(attemptId: string, studentId: string, manager?: EntityManager): Promise<AttemptRow | null> {
    const rows = await (manager ?? this.dataSource.manager).query<AttemptRow[]>(
      `SELECT a.*,s.test_id,s.version FROM test_attempts a
       JOIN test_snapshots s ON s.id=a.snapshot_id WHERE a.id=$1 AND a.student_id=$2 AND a.component<>'FULL_TEST'`,
      [attemptId, studentId]);
    return rows[0] ?? null;
  }

  async findSummary(attemptId: string, studentId: string): Promise<LockedAttemptRow | null> {
    const rows = await this.dataSource.query<LockedAttemptRow[]>(
      `SELECT a.*,s.test_id,s.version,s.snapshot #>> '{details,title}' AS test_title FROM test_attempts a
       JOIN test_snapshots s ON s.id=a.snapshot_id WHERE a.id=$1 AND a.student_id=$2 AND a.component<>'FULL_TEST'`,
      [attemptId, studentId]);
    return rows[0] ?? null;
  }

  async metadata(attemptId: string, studentId: string): Promise<AttemptMetadata | null> {
    const rows = await this.dataSource.query<AttemptMetadata[]>(
      "SELECT id,snapshot_id,component,purpose,full_test_attempt_id FROM test_attempts WHERE id=$1 AND student_id=$2 AND component<>'FULL_TEST'", [attemptId, studentId]);
    return rows[0] ?? null;
  }

  async serverTime(manager?: EntityManager): Promise<Date> {
    const rows = await (manager ?? this.dataSource.manager).query<Array<{ current_time: Date }>>(
      'SELECT clock_timestamp() AS current_time');
    return rows[0].current_time;
  }

  async snapshot(snapshotId: string, manager?: EntityManager): Promise<Record<string, unknown>> {
    const rows = await (manager ?? this.dataSource.manager).query<Array<{ snapshot: Record<string, unknown> }>>(
      'SELECT snapshot FROM test_snapshots WHERE id=$1 AND schema_version=1', [snapshotId]);
    if (!rows[0]) throw new ApplicationError('ATTEMPT_INVALID_SNAPSHOT', 'Test snapshot is missing or unsupported.', 422);
    return rows[0].snapshot;
  }

  async idExists(attemptId: string, manager: EntityManager): Promise<boolean> {
    const rows = await manager.query<Array<{ id: string }>>('SELECT id FROM test_attempts WHERE id=$1', [attemptId]);
    return rows.length > 0;
  }

  async active(testId: string, studentId: string, manager: EntityManager): Promise<AttemptRow | null> {
    const rows = await manager.query<AttemptRow[]>(
      `SELECT a.*,s.test_id,s.version FROM test_attempts a
       JOIN test_snapshots s ON s.id=a.snapshot_id
       JOIN attempt_progress p ON p.attempt_id=a.id
       WHERE s.test_id=$1 AND a.student_id=$2 AND a.status='IN_PROGRESS' AND a.purpose='EXAM'
         AND a.full_test_attempt_id IS NULL AND a.component<>'FULL_TEST' AND p.sealed_at IS NULL AND (a.expires_at IS NULL OR a.expires_at>clock_timestamp())
       ORDER BY a.started_at DESC LIMIT 1`, [testId, studentId]);
    return rows[0] ?? null;
  }

  async progress(attemptId: string, manager?: EntityManager, lock = false): Promise<ProgressRow | null> {
    const rows = await (manager ?? this.dataSource.manager).query<ProgressRow[]>(
      `SELECT * FROM attempt_progress WHERE attempt_id=$1${lock ? ' FOR UPDATE' : ''}`, [attemptId]);
    return rows[0] ?? null;
  }

  async lockAttempt(attemptId: string, studentId: string, manager: EntityManager): Promise<LockedAttemptRow | null> {
    const rows = await manager.query<LockedAttemptRow[]>(
      `SELECT * FROM test_attempts WHERE id=$1 AND student_id=$2 AND component<>'FULL_TEST' FOR UPDATE`, [attemptId, studentId]);
    return rows[0] ?? null;
  }

  async dueProgress(manager: EntityManager, excludedIds: string[] = []): Promise<Array<ProgressRow & { student_id: string }>> {
    return manager.query<Array<ProgressRow & { student_id: string }>>(
      `SELECT p.*,a.student_id FROM attempt_progress p
       JOIN test_attempts a ON a.id=p.attempt_id
        WHERE a.full_test_attempt_id IS NULL AND a.status='IN_PROGRESS' AND a.purpose='EXAM' AND a.expires_at<=clock_timestamp() AND p.sealed_at IS NULL
          AND NOT (p.attempt_id=ANY($1::uuid[]))
        ORDER BY a.expires_at,a.id LIMIT 1 FOR UPDATE OF p SKIP LOCKED`, [excludedIds]);
  }

  async saveProgress(manager: EntityManager, attemptId: string, answers: Answers, revision: number, progress: Record<string, unknown>): Promise<SavedProgressRow> {
    const rows = await manager.query<SavedProgressRow[]>(
      `UPDATE attempt_progress SET answers=$2::jsonb,progress=$3::jsonb,revision=$4,saved_at=clock_timestamp()
       WHERE attempt_id=$1 AND sealed_at IS NULL RETURNING revision,saved_at,progress`,
      [attemptId, JSON.stringify(answers), JSON.stringify(progress), revision]);
    const saved = firstMutationRow<SavedProgressRow>(rows);
    return saved;
  }

  async complete(manager: EntityManager, attemptId: string, result: AssessmentResult, submittedAt?: Date, estimatedCefr?: string | null): Promise<LockedAttemptRow> {
    const rows = await manager.query<LockedAttemptRow[]>(
      `UPDATE test_attempts SET status='SUBMITTED',grading_status=$2::grading_status,
       result=$3::jsonb,score=$4,max_score=$5,result_source=$6::result_source,
       submitted_at=COALESCE($7::timestamptz,clock_timestamp()),
       completed_at=CASE WHEN $2::grading_status IN ('COMPLETED','NOT_STARTED') THEN clock_timestamp() ELSE NULL END,
       estimated_cefr=$8,
       updated_at=clock_timestamp()
       WHERE id=$1 RETURNING *`,
      [attemptId, result.method === 'OBJECTIVE' || result.method === 'SIMULATED' ? 'COMPLETED' : result.method === 'UNASSESSED' ? 'NOT_STARTED' : 'QUEUED', JSON.stringify(result),
        result.score, result.maxScore, result.method === 'OBJECTIVE' ? 'AUTOMATIC' : null, submittedAt ?? null, estimatedCefr ?? null]);
    const completed = firstMutationRow<LockedAttemptRow>(rows);
    return completed;
  }

  async history(studentId: string, component: SkillComponent | 'FULL_TEST' | undefined, page: number, pageSize: number,
    mode?: string, search?: string, sort = 'desc', purpose: AttemptPurpose = 'EXAM',
    options: {includeChildren?:string; source?:string; state?:string} = {}) {
    const values: unknown[] = [studentId, purpose];
    const filters = ["(a.component='FULL_TEST' OR a.status='SUBMITTED')", 'a.purpose=$2'];
    if (purpose === 'EXAM') filters.push("a.scope='FULL_SKILL'");
    if (component) { values.push(component); filters.push(`a.component=$${values.length}`); }
    if (!component || options.includeChildren === 'false') filters.push('a.full_test_attempt_id IS NULL');
    if (options.source) { values.push(options.source); filters.push(`p.progress->>'source'=$${values.length}`); }
    if (options.state === 'WAITING_AI') filters.push("a.status='SUBMITTED' AND a.grading_status IN ('QUEUED','PROCESSING')");
    else if (options.state) {values.push(options.state);filters.push(`a.status=$${values.length}`);}
    const title = "coalesce(s.snapshot #>> '{details,title}', p.progress->>'title')";
    const joins = `FROM test_attempts a LEFT JOIN test_snapshots s ON s.id=a.snapshot_id
      LEFT JOIN attempt_progress p ON p.attempt_id=a.id AND a.component='FULL_TEST'
      LEFT JOIN test_attempts parent ON parent.id=a.full_test_attempt_id`;
    const locked = `NOT ${childResultVisible('a')}`;
    if (mode === 'full') filters.push("a.scope='FULL_SKILL'");
    else if (/^part[1-4]$/.test(mode ?? '')) {
      values.push(Number(mode!.slice(4)));
      filters.push(`a.scope='PART' AND a.part_number=$${values.length}`);
    }
    if (search?.trim()) {
      values.push(`%${search.trim().replace(/[%_\\]/g, value => `\\${value}`)}%`);
      filters.push(`${title} ILIKE $${values.length} ESCAPE '\\'`);
    }
    const filter = filters.length ? `AND ${filters.join(' AND ')}` : '';
    const direction = sort === 'asc' ? 'ASC' : 'DESC';
    const rows = await this.dataSource.query<Array<Record<string, unknown>>>(
      `SELECT a.id AS "attemptId",s.test_id AS "testId",s.version,
              ${title} AS title,a.component,a.purpose,a.scope,a.part_number AS "partNumber",
              CASE WHEN NOT (${locked}) AND a.component='READING' THEN jsonb_build_object('method',a.result->>'method',
                'parts',a.result->'parts','counts',a.result->'counts') END AS "readingGrade",
               a.full_test_attempt_id AS "parentId",parent.status AS "parentStatus",p.progress->>'source' AS source,
              CASE WHEN a.component='FULL_TEST' THEN (SELECT jsonb_agg(jsonb_build_object('component',c.component,'status',c.status,
                'score',CASE WHEN a.purpose='PRACTICE' OR a.status IN ('SUBMITTED','ABANDONED') THEN c.score END,
                'cefr',CASE WHEN a.purpose='PRACTICE' OR a.status IN ('SUBMITTED','ABANDONED') THEN c.estimated_cefr END) ORDER BY c.started_at,c.id)
                FROM test_attempts c WHERE c.full_test_attempt_id=a.id) END AS children,
              a.status,a.grading_status AS "gradingStatus",CASE WHEN NOT (${locked}) THEN a.score::float8 END AS score,CASE WHEN NOT (${locked}) THEN a.max_score::float8 END AS "maxScore",
              CASE WHEN (${locked}) THEN NULL WHEN a.component='SPEAKING' AND a.scope='PART' THEN NULL
                ELSE a.estimated_cefr END AS "estimatedCefr",a.result->>'method' AS "assessmentMethod",a.started_at AS "startedAt",
              a.submitted_at AS "submittedAt",p.progress->>'endedAt' AS "endedAt",a.completed_at AS "completedAt"
       ${joins}
       WHERE a.student_id=$1 ${filter} ORDER BY a.started_at ${direction},a.id ${direction}
       LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, pageSize, (page - 1) * pageSize]);
    const includeSkillTotal = !component && options.state === 'SUBMITTED' && pageSize === 1;
    const skillTotal = includeSkillTotal ? `, (SELECT count(*)::int FROM test_attempts skill WHERE skill.student_id=$1
      AND skill.purpose=$2 AND skill.status='SUBMITTED' AND skill.component<>'FULL_TEST'
      AND ${childResultVisible('skill')} AND (skill.purpose<>'EXAM' OR skill.scope='FULL_SKILL')) AS "skillTotal"` : '';
    const count = await this.dataSource.query<Array<{ total: string; skillTotal?: number }>>(
      `SELECT count(*)::text AS total ${skillTotal} ${joins}
       WHERE a.student_id=$1 ${filter}`, values);
    const historyRows = rows.map(({ readingGrade, ...row }) => {
      if (row.component !== 'READING' || !readingGrade) return row;
      const estimate = readingCefrEstimate({ component: 'READING', scope: String(row.scope), status: String(row.status),
        score: row.score as number | null, max_score: row.maxScore as number | null,
        result: readingGrade as Parameters<typeof readingCefrEstimate>[0]['result'] });
      return { ...row, estimatedCefr: estimate?.level ?? null };
    });
    return { rows: historyRows, total: Number(count[0]?.total ?? 0), skillTotal: count[0]?.skillTotal };
  }

  /** Read only revision metadata, not the large assessment payloads. Covers worker updates too. */
  async dashboardCacheState(studentId: string): Promise<{ timezone: string; revision: string }> {
    const [state] = await this.dataSource.query<Array<{ timezone: string; revision: string }>>(
      `SELECT u.timezone, md5(COALESCE((
        SELECT string_agg(ROW(a.id,a.component,a.purpose,a.scope,a.part_number,a.status,
          a.grading_status,a.submitted_at,a.updated_at,a.assessment_revision,
          a.score,a.max_score,a.estimated_cefr)::text, '|' ORDER BY a.id)
        FROM test_attempts a WHERE a.student_id=u.id AND (a.component='FULL_TEST' OR a.status='SUBMITTED')
      ), '')) AS revision FROM users u WHERE u.id=$1`, [studentId]);
    return state ?? { timezone: 'UTC', revision: 'no-user' };
  }

  async dashboardAttempts(studentId: string): Promise<DashboardAttemptRow[]> {
    return this.dataSource.query<DashboardAttemptRow[]>(
      `SELECT component,submitted_at AS "submittedAt",score::float8 AS score,
              max_score::float8 AS "maxScore",estimated_cefr AS "estimatedCefr",
              CASE WHEN result IS NULL THEN NULL ELSE jsonb_build_object(
                'method',result->>'method','parts',result->'parts','counts',result->'counts') END AS result
       FROM test_attempts
       WHERE ${childResultVisible()} AND student_id=$1 AND component<>'FULL_TEST' AND purpose='EXAM' AND scope='FULL_SKILL'
         AND status='SUBMITTED' AND submitted_at IS NOT NULL
       ORDER BY submitted_at ASC`, [studentId]);
  }

  async states(studentId: string, testIds: string[], purpose: AttemptPurpose = 'EXAM') {
    return this.dataSource.query<Array<Record<string, unknown>>>(
      `SELECT DISTINCT ON (s.test_id)
              a.id AS "attemptId",s.test_id AS "testId",a.status,a.grading_status AS "gradingStatus",a.score::float8 AS score,
              a.max_score::float8 AS "maxScore",a.started_at AS "startedAt",a.submitted_at AS "submittedAt"
       FROM test_attempts a JOIN test_snapshots s ON s.id=a.snapshot_id
       WHERE a.full_test_attempt_id IS NULL AND a.component<>'FULL_TEST' AND a.student_id=$1 AND s.test_id=ANY($2::uuid[]) AND a.purpose=$3
       ORDER BY s.test_id,a.started_at DESC,a.id DESC`,
      [studentId, testIds, purpose],
    );
  }
}
