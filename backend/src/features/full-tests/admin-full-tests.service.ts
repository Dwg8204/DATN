import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';
import { ListTestsQueryDto } from '../../common/tests/list-tests-query.dto';
import { SkillComponent, AttemptPurpose } from '../test-attempts/types/attempt.type';
import { Candidate, DURATION_MINUTES, eligible, FullTestSnapshot, validOrder } from './full-test.policy';
import { SaveFullTestDto } from './admin-full-tests.dto';

type Child = Candidate & {
  test_id: string;
  snapshot_id: string;
  version: number;
  snapshot: { details?: { title?: string } };
  title: string;
};
type Selection = FullTestSnapshot['components'][number] & { version: number };
type SetRow = {
  id: string;
  title: string;
  cover: { pictureUrl?: string };
  status: string;
  purpose: AttemptPurpose;
  version: number;
  part_contents: { order: SkillComponent[]; components: Selection[]; description: string };
};

const childQuery = `SELECT t.component,t.purpose,t.scope,t.status,t.archived_at,t.is_placement,t.published_snapshot_id,t.title,
  s.test_id,s.id AS snapshot_id,s.version,s.schema_version,s.snapshot
  FROM test_snapshots s JOIN tests t ON t.id=s.test_id`;

function selection(row: Child, component: SkillComponent): Selection {
  return {
    testId: row.test_id,
    component,
    snapshotId: row.snapshot_id,
    version: row.version,
    title: row.snapshot.details?.title ?? row.title,
    durationMinutes: DURATION_MINUTES[component],
  };
}

@Injectable()
export class AdminFullTestsService {
  constructor(private readonly db: DataSource) {}

  async candidates(purpose: AttemptPurpose) {
    const rows: Child[] = await this.db.query(
      childQuery +
        ` WHERE t.component<>'FULL_TEST' AND t.purpose=$1 AND t.scope='FULL_SKILL'
      AND s.id=t.published_snapshot_id AND t.status='PUBLISHED' AND NOT t.is_placement ORDER BY t.title,t.id`,
      [purpose],
    );
    return rows.flatMap((row) =>
      row.component !== 'FULL_TEST' && eligible(row, row.component, purpose, row.snapshot)
        ? [selection(row, row.component)]
        : [],
    );
  }

  async list(q: ListTestsQueryDto) {
    const where = `component='FULL_TEST' AND ($1::text IS NULL OR purpose::text=$1) AND ($2::text IS NULL OR status::text=$2)
      AND strpos(lower(title),lower($3))>0`;
    const params = [q.purpose ?? null, q.status ?? null, q.search?.trim() ?? ''];
    const [{ total }] = await this.db.query(
      `SELECT count(*)::int AS total FROM tests WHERE ${where}`,
      params,
    );
    const tests = await this.db.query(
      `SELECT id,title,status,version,purpose,cover,part_contents,
      (SELECT count(*)::int FROM test_attempts a JOIN test_snapshots s ON s.id=a.snapshot_id WHERE s.test_id=t.id) AS attempts,
      (SELECT count(*)::int FROM jsonb_array_elements(part_contents->'components') c
        JOIN tests child ON child.id=(c->>'testId')::uuid WHERE child.status<>'PUBLISHED'
        OR child.is_placement OR child.published_snapshot_id IS DISTINCT FROM (c->>'snapshotId')::uuid) AS warnings
      FROM tests t WHERE ${where} ORDER BY updated_at DESC,id LIMIT $4 OFFSET $5`,
      [...params, q.pageSize, (q.page - 1) * q.pageSize],
    );
    return { tests, total };
  }

  async previewChild(id: string, snapshotId: string) {
    const [row] = await this.db.query(
      childQuery + " WHERE s.test_id=$1 AND s.id=$2 AND t.component<>'FULL_TEST'",
      [id, snapshotId],
    );
    if (!row) throw new NotFoundException('Snapshot not found');
    return row.snapshot;
  }

  usedBy(id: string) {
    return this.db.query(
      `SELECT t.id,t.title FROM tests t JOIN test_snapshots s ON s.id=t.published_snapshot_id
      WHERE t.component='FULL_TEST' AND t.status='PUBLISHED' AND s.snapshot->'components' @> $1::jsonb ORDER BY t.title`,
      [JSON.stringify([{ testId: id }])],
    );
  }

  async get(id: string, manager = this.db.manager, lock = false): Promise<SetRow> {
    const [row] = await manager.query(
      `SELECT id,title,cover,status,purpose,version,part_contents FROM tests WHERE id=$1 AND component='FULL_TEST'${lock ? ' FOR UPDATE' : ''}`,
      [id],
    );
    if (!row) throw new NotFoundException('Full Test not found');
    return row;
  }

  private assertEditable(row: SetRow, version?: number) {
    if (row.version !== version || row.status === 'ARCHIVED')
      throw new ConflictException('Reload this Full Test before editing.');
  }

  private async resolve(
    manager: EntityManager,
    parts: SaveFullTestDto['components'],
    purpose: AttemptPurpose,
  ) {
    const rows: Child[] = await manager.query(
      childQuery + ' WHERE s.id=ANY($1::uuid[]) ORDER BY t.id FOR SHARE OF t',
      [parts.map((p) => p.snapshotId)],
    );
    if (new Set(parts.map((p) => p.component)).size !== parts.length)
      throw new BadRequestException('Duplicate component');
    return parts.map((p) => {
      const row = rows.find((r) => r.snapshot_id === p.snapshotId);
      if (!row || !eligible(row, p.component, purpose, row.snapshot))
        throw new BadRequestException('Unavailable component: ' + p.component);
      return selection(row, p.component);
    });
  }

  private audit(manager: EntityManager, actor: string, action: string, id: string, version: number) {
    return manager.query(
      `INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,changes)
      VALUES($1,$2,'FULL_TEST',$3,$4)`,
      [actor, action, id, { version }],
    );
  }

  save(actor: string, dto: SaveFullTestDto, id?: string) {
    if (!dto.title.trim() || !validOrder(dto.order))
      throw new BadRequestException('Title and five ordered components are required');
    return this.db.transaction(async (manager) => {
      if (id) this.assertEditable(await this.get(id, manager, true), dto.version);
      const components = await this.resolve(manager, dto.components, dto.purpose);
      const values = [
        actor,
        dto.title.trim(),
        dto.purpose,
        { pictureUrl: dto.pictureUrl },
        { order: dto.order, description: dto.description, components },
      ];
      const statement = id
        ? `UPDATE tests SET updated_by=$1,title=$2,purpose=$3,cover=$4,part_contents=$5,
            status='DRAFT',version=version+1,updated_at=now() WHERE id=$6`
        : `INSERT INTO tests(created_by,updated_by,title,purpose,cover,part_contents,component,scope)
            VALUES($1,$1,$2,$3,$4,$5,'FULL_TEST','FULL_SKILL')`;
      const [saved] = await manager.query(
        `WITH saved AS (${statement} RETURNING id,version) SELECT * FROM saved`,
        id ? [...values, id] : values,
      );
      await this.audit(manager, actor, id ? 'UPDATE_FULL_TEST' : 'CREATE_FULL_TEST', saved.id, saved.version);
      return this.get(saved.id, manager);
    });
  }

  transition(id: string, actor: string, version: number, action: 'publish' | 'archive') {
    return this.db.transaction(async (manager) => {
      const row = await this.get(id, manager, true);
      this.assertEditable(row, version);
      if (action === 'archive') {
        await manager.query(
          "UPDATE tests SET status='ARCHIVED',archived_at=now(),updated_at=now(),updated_by=$2,version=version+1 WHERE id=$1",
          [id, actor],
        );
      } else {
        const { order, components, description } = row.part_contents;
        if (row.status !== 'DRAFT' || !validOrder(order) || components.length !== 5)
          throw new BadRequestException('Complete all five components before publishing');
        const pinned = await this.resolve(manager, components, row.purpose);
        const snapshot: FullTestSnapshot = {
          kind: 'FULL_TEST',
          details: { title: row.title, description, cover: row.cover },
          order,
          components: order.map((skill) => pinned.find((p) => p.component === skill)!),
        };
        const hash = createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
        const [saved] = await manager.query(
          `INSERT INTO test_snapshots(test_id,version,schema_version,snapshot,content_hash)
          VALUES($1,$2,1,$3,$4) RETURNING id`,
          [id, version + 1, snapshot, hash],
        );
        await manager.query(
          `UPDATE tests SET status='PUBLISHED',published_at=now(),updated_at=now(),updated_by=$2,
          published_snapshot_id=$3,version=version+1 WHERE id=$1`,
          [id, actor, saved.id],
        );
      }
      await this.audit(
        manager,
        actor,
        action === 'publish' ? 'PUBLISH_FULL_TEST' : 'ARCHIVE_FULL_TEST',
        id,
        version + 1,
      );
      return this.get(id, manager);
    });
  }
}
