import { EntityManager } from 'typeorm';
import {
  AttemptPurpose,
  SkillComponent,
} from '../../test-attempts/types/attempt.type';
import {
  Candidate,
  DURATION_MINUTES,
  FullTestEligibilityPolicy,
  FullTestSnapshot,
} from '../full-test.policy';
export type CandidateTestRow = Candidate & {
  test_id: string;
  snapshot_id: string;
  version: number;
  snapshot: { details?: { title?: string } };
  title: string;
};
export type Selection = FullTestSnapshot['components'][number] & {
  version: number;
};
export const childQuery = `SELECT t.component,t.purpose,t.scope,t.status,t.archived_at,t.is_placement,t.published_snapshot_id,t.title,
  s.test_id,s.id AS snapshot_id,s.version,s.schema_version,s.snapshot
  FROM test_snapshots s JOIN tests t ON t.id=s.test_id`;

export function pinCandidate(
  row: CandidateTestRow,
  component: SkillComponent,
): Selection {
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
  eligibility: FullTestEligibilityPolicy,
) {
  const rows: CandidateTestRow[] = await manager.query(
    childQuery + ' WHERE s.id=ANY($1::uuid[]) ORDER BY t.id FOR SHARE OF t',
    [parts.map((p) => p.snapshotId)],
  );
  const resolved: Selection[] = [];
  const unavailable: SkillComponent[] = [];
  const seen = new Set<SkillComponent>();
  for (const part of parts) {
    const row = rows.find(
      (candidate) => candidate.snapshot_id === part.snapshotId,
    );
    if (
      seen.has(part.component) ||
      !row ||
      !eligibility.eligible(row, part.component, purpose, row.snapshot)
    )
      unavailable.push(part.component);
    else resolved.push(pinCandidate(row, part.component));
    seen.add(part.component);
  }
  return { resolved, unavailable };
}
