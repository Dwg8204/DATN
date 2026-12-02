import { ApplicationError } from '../../../common/errors/application.error';
import { ListTestsQueryDto } from '../../../common/tests/list-tests-query.dto';
import { SkillComponent } from '../../test-attempts/types/attempt.type';
import { Selection } from './session-selection';
import { EntityManager } from 'typeorm';
import { AttemptPurpose } from '../../test-attempts/types/attempt.type';
import {
  CandidateTestRow,
  childQuery,
  pinCandidate,
} from './session-selection';
import {
  FullTestEligibilityPolicy,
  FullTestSnapshot,
} from '../full-test.policy';
export type SetRow = {
  id: string;
  title: string;
  cover: { pictureUrl?: string };
  status: string;
  purpose: AttemptPurpose;
  version: number;
  part_contents: {
    order: SkillComponent[];
    components: Selection[];
    description: string;
  };
};

export class FullTestSetsRepository {
  static async candidates(
    manager: EntityManager,
    purpose: AttemptPurpose,
    eligibility: FullTestEligibilityPolicy,
  ) {
    const rows: CandidateTestRow[] = await manager.query(
      childQuery +
        ` WHERE t.component<>'FULL_TEST' AND t.purpose=$1 AND t.scope='FULL_SKILL'
      AND s.id=t.published_snapshot_id AND t.status='PUBLISHED' AND NOT t.is_placement ORDER BY t.title,t.id`,
      [purpose],
    );
    return rows.flatMap((row) =>
      row.component !== 'FULL_TEST' &&
      eligibility.eligible(row, row.component, purpose, row.snapshot)
        ? [pinCandidate(row, row.component)]
        : [],
    );
  }

  static candidateAttempts(
    manager: EntityManager,
    studentId: string,
    purpose: AttemptPurpose,
  ) {
    return manager.query(
      `SELECT s.test_id,count(*)::int AS n FROM test_attempts a JOIN test_snapshots s ON s.id=a.snapshot_id
      WHERE a.student_id=$1 AND a.purpose=$2 AND a.status='SUBMITTED' AND a.component<>'FULL_TEST' GROUP BY s.test_id`,
      [studentId, purpose],
    );
  }
  static setHistory(
    manager: EntityManager,
    studentId: string,
    purpose: AttemptPurpose,
  ) {
    return manager.query(
      `SELECT DISTINCT ON(s.test_id) s.test_id,a.id,a.status,
      ARRAY(SELECT c.component::text FROM test_attempts c WHERE c.full_test_attempt_id=a.id AND c.status='SUBMITTED') AS completed,
      first_value(a.started_at) OVER w AS latest_started_at, first_value(a.submitted_at) OVER w AS latest_submitted_at,
      first_value(a.id) OVER w AS latest_result,first_value(a.estimated_cefr) OVER w AS estimated_cefr,
      count(*) FILTER(WHERE a.status='SUBMITTED') OVER(PARTITION BY s.test_id)::int AS attempts FROM test_attempts a JOIN test_snapshots s ON s.id=a.snapshot_id
      WHERE a.student_id=$1 AND a.component='FULL_TEST' AND a.purpose=$2 WINDOW w AS (PARTITION BY s.test_id ORDER BY (a.status='SUBMITTED') DESC,a.submitted_at DESC NULLS LAST,a.started_at DESC,a.id DESC) ORDER BY s.test_id,a.started_at DESC`,
      [studentId, purpose],
    );
  }
  static publishedSets(manager: EntityManager, purpose: AttemptPurpose) {
    return manager.query<Array<{ id: string; snapshot: FullTestSnapshot }>>(
      `SELECT t.id,s.snapshot FROM tests t JOIN test_snapshots s ON s.id=t.published_snapshot_id
       WHERE t.component='FULL_TEST' AND t.status='PUBLISHED' AND t.purpose=$1 ORDER BY t.updated_at DESC,t.id`,
      [purpose],
    );
  }
  static async list(manager: EntityManager, q: ListTestsQueryDto) {
    const where = `component='FULL_TEST' AND ($1::text IS NULL OR purpose::text=$1) AND ($2::text IS NULL OR status::text=$2)
      AND strpos(lower(title),lower($3))>0`;
    const params = [
      q.purpose ?? null,
      q.status ?? null,
      q.search?.trim() ?? '',
    ];
    const [{ total }] = await manager.query(
      `SELECT count(*)::int AS total FROM tests WHERE ${where}`,
      params,
    );
    const tests = await manager.query(
      `SELECT id,title,status,version,purpose,cover,part_contents,created_at,
      (status='PUBLISHED' AND version > (SELECT s.version FROM test_snapshots s WHERE s.id=t.published_snapshot_id)) AS "unpublishedChanges",
      (SELECT count(*)::int FROM test_attempts a JOIN test_snapshots s ON s.id=a.snapshot_id WHERE s.test_id=t.id) AS attempts,
      (SELECT count(*)::int FROM jsonb_array_elements(part_contents->'components') c
        JOIN tests child ON child.id=(c->>'testId')::uuid WHERE child.status<>'PUBLISHED'
        OR child.is_placement OR child.published_snapshot_id IS DISTINCT FROM (c->>'snapshotId')::uuid) AS warnings
      FROM tests t WHERE ${where} ORDER BY updated_at DESC,id LIMIT $4 OFFSET $5`,
      [...params, q.pageSize, (q.page - 1) * q.pageSize],
    );
    return { tests, total };
  }

  static async previewChild(
    manager: EntityManager,
    id: string,
    snapshotId: string,
  ) {
    const [row] = await manager.query(
      childQuery +
        " WHERE s.test_id=$1 AND s.id=$2 AND t.component<>'FULL_TEST'",
      [id, snapshotId],
    );
    if (!row)
      throw new ApplicationError(
        'FULL_TEST_SNAPSHOT_NOT_FOUND',
        'Snapshot not found',
        404,
      );
    return row.snapshot;
  }

  static usedBy(manager: EntityManager, id: string) {
    return manager.query(
      `SELECT t.id,t.title FROM tests t JOIN test_snapshots s ON s.id=t.published_snapshot_id
      WHERE t.component='FULL_TEST' AND t.status='PUBLISHED' AND s.snapshot->'components' @> $1::jsonb ORDER BY t.title`,
      [JSON.stringify([{ testId: id }])],
    );
  }

  static async get(
    id: string,
    manager: EntityManager,
    lock = false,
  ): Promise<SetRow> {
    const [row] = await manager.query(
      `SELECT id,title,cover,status,purpose,version,part_contents FROM tests WHERE id=$1 AND component='FULL_TEST'${lock ? ' FOR UPDATE' : ''}`,
      [id],
    );
    if (!row)
      throw new ApplicationError(
        'FULL_TEST_SET_NOT_FOUND',
        'Full Test not found',
        404,
      );
    return row;
  }

  static audit(
    manager: EntityManager,
    actor: string,
    action: string,
    id: string,
    version: number,
  ) {
    return manager.query(
      `INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,changes)
      VALUES($1,$2,'FULL_TEST',$3,$4)`,
      [actor, action, id, { version }],
    );
  }

  static async save(
    manager: EntityManager,
    id: string | undefined,
    values: unknown[],
  ) {
    const statement = id
      ? `UPDATE tests SET updated_by=$1,title=$2,purpose=$3,cover=$4,part_contents=$5,
            status=CASE WHEN published_snapshot_id IS NULL THEN 'DRAFT' ELSE status END,version=version+1,updated_at=now() WHERE id=$6`
      : `INSERT INTO tests(created_by,updated_by,title,purpose,cover,part_contents,component,scope)
            VALUES($1,$1,$2,$3,$4,$5,'FULL_TEST','FULL_SKILL')`;
    const [saved] = await manager.query(
      `WITH saved AS (${statement} RETURNING id,version) SELECT * FROM saved`,
      id ? [...values, id] : values,
    );
    return saved;
  }
  static archive(manager: EntityManager, id: string, actor: string) {
    return manager.query(
      "UPDATE tests SET status='ARCHIVED',archived_at=now(),updated_at=now(),updated_by=$2,version=version+1 WHERE id=$1",
      [id, actor],
    );
  }
  static async publish(
    manager: EntityManager,
    id: string,
    actor: string,
    version: number,
    snapshot: FullTestSnapshot,
    hash: string,
  ) {
    const [saved] = await manager.query(
      `INSERT INTO test_snapshots(test_id,version,schema_version,snapshot,content_hash)
          VALUES($1,$2,1,$3,$4) RETURNING id`,
      [id, version, snapshot, hash],
    );
    await manager.query(
      `UPDATE tests SET status='PUBLISHED',published_at=now(),updated_at=now(),updated_by=$2,
          published_snapshot_id=$3,version=version+1 WHERE id=$1`,
      [id, actor, saved.id],
    );
  }
}
