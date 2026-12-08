import { dynamicEnabled } from '../../config/personalization-dynamic';
import { EntityManager } from 'typeorm';
import { AbilityProfile, CEFR_LABELS, CEFR_LEVELS } from './ability-profile';
import { SkillComponent } from '../test-attempts/types/attempt.type';
export const PLACEMENT_REQUIRED = [
  'GRAMMAR_VOCAB',
  'READING',
  'LISTENING',
] as const;
export const requiredPlacement = (): readonly SkillComponent[] => dynamicEnabled()
  ? [...PLACEMENT_REQUIRED, 'WRITING', 'SPEAKING'] : PLACEMENT_REQUIRED;
export const missingPlacement = (profile: AbilityProfile, required: readonly SkillComponent[] = requiredPlacement()) =>
  required.filter(
    (skill) =>
      !profile.bySkill.some((s) => s.skill === skill && (s.assessmentComplete ?? s.status !== 'NONE')),
  );
export const REGULAR_TEST_SQL = `t.component<>'FULL_TEST' AND NOT t.is_placement AND NOT EXISTS(SELECT 1 FROM tests placement WHERE placement.placement_family_id=t.placement_family_id AND placement.is_placement)`;
export async function placementTests(manager: EntityManager) {
  return manager.query<
    Array<{
      skill: SkillComponent;
      testId: string;
      title: string;
      purpose: string;
      partNumber?: number;
    }>
  >(`SELECT DISTINCT ON(t.component) t.component AS skill,t.id AS "testId",t.title,t.purpose ${dynamicEnabled()?',t.part_number AS "partNumber"':''} FROM tests t JOIN test_snapshots s ON s.id=t.published_snapshot_id
 WHERE ${dynamicEnabled() ? `((t.is_placement AND t.scope='FULL_SKILL' AND t.component NOT IN ('WRITING','SPEAKING'))
 OR (t.scope='PART' AND EXISTS(SELECT 1 FROM tests parent WHERE parent.is_placement AND parent.placement_family_id=t.placement_family_id AND parent.component=t.component) AND t.purpose='PRACTICE' AND ((t.component='WRITING' AND t.part_number=3) OR (t.component='SPEAKING' AND t.part_number=2))))` : "t.is_placement AND t.scope='FULL_SKILL'"} AND t.status='PUBLISHED' AND t.archived_at IS NULL AND s.schema_version=1 ORDER BY t.component,(t.purpose='EXAM') DESC,t.id`);
}
export const suggestedTarget = (profile: AbilityProfile) =>
  profile.overall.band
    ? CEFR_LABELS[Math.min(5, CEFR_LEVELS[profile.overall.band] + 1)]
    : null;
