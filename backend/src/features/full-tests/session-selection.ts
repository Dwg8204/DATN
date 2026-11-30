import { BadRequestException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { AttemptPurpose, SkillComponent } from '../test-attempts/types/attempt.type';
import { Candidate, DURATION_MINUTES, eligible, FullTestSnapshot } from './full-test.policy';
export type Child = Candidate & {
  test_id: string;
  snapshot_id: string;
  version: number;
  snapshot: { details?: { title?: string } };
  title: string;
};
export type Selection = FullTestSnapshot['components'][number] & { version: number };
export const childQuery = `SELECT t.component,t.purpose,t.scope,t.status,t.archived_at,t.is_placement,t.published_snapshot_id,t.title,
  s.test_id,s.id AS snapshot_id,s.version,s.schema_version,s.snapshot
  FROM test_snapshots s JOIN tests t ON t.id=s.test_id`;

export function selection(row: Child, component: SkillComponent): Selection {
  return {
    testId: row.test_id,
    component,
    snapshotId: row.snapshot_id,
    version: row.version,
    title: row.snapshot.details?.title ?? row.title,
    durationMinutes: DURATION_MINUTES[component],
  };
}

export async function resolveSelection(
  manager: EntityManager,
  parts: ReadonlyArray<{ component: SkillComponent; snapshotId: string }>,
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
      throw new BadRequestException({
        message: 'Unavailable component: ' + p.component,
        components: [p.component],
      });
    return selection(row, p.component);
  });
}
