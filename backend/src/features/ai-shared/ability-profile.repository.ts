import { dynamicEnabled } from '../../config/personalization-dynamic';
import { childResultVisible } from '../full-tests/result-visibility';
import { EntityManager } from "typeorm";
import { AbilityAttempt, buildAbilityProfile } from "./ability-profile";
/** Bounded historical evidence, independent of any learning goal. */
export async function readAbilityProfile(
  manager: EntityManager,
  userId: string,
  asOf: Date,
) {
  const fields =
    "id,component,purpose,scope,part_number,status,submitted_at,score,max_score,estimated_cefr,result";
  const productive = dynamicEnabled() ? `, EXISTS(SELECT 1 FROM test_snapshots s JOIN tests t ON t.id=s.test_id
    JOIN tests parent ON parent.placement_family_id=t.placement_family_id AND parent.is_placement AND parent.component=t.component
    WHERE s.id=test_attempts.snapshot_id AND t.scope='PART' AND result->>'method'='AI'
    AND ((t.component='WRITING' AND t.part_number=3) OR (t.component='SPEAKING' AND t.part_number=2))) AS productive_placement` : '';
  const projection = fields + (productive ? ',productive_placement' : '');
  const rows = await manager.query<AbilityAttempt[]>(
    `WITH eligible AS (
 SELECT ${fields}${productive} FROM test_attempts WHERE ${childResultVisible()} AND component<>'FULL_TEST' AND student_id=$1 AND status='SUBMITTED' AND submitted_at<=$2 AND result->>'method' IN ('OBJECTIVE','AI')),
 full_ranked AS (SELECT *,row_number() OVER(PARTITION BY component ORDER BY submitted_at DESC,id ASC) rn FROM eligible
 WHERE scope='FULL_SKILL' AND ((component='GRAMMAR_VOCAB' AND result->>'method'='OBJECTIVE' AND score IS NOT NULL AND max_score>0 AND score BETWEEN 0 AND max_score) OR estimated_cefr IN ('A1','A2','B1','B2','C','C1','C2') OR (component='READING' AND result->>'method'='OBJECTIVE' AND score IS NOT NULL AND max_score>0 AND score BETWEEN 0 AND max_score AND (SELECT count(DISTINCT (p->>'partNumber')::int) FROM jsonb_array_elements(COALESCE(result->'parts','[]'::jsonb)) p WHERE (p->>'partNumber')::int BETWEEN 1 AND 4 AND (p->>'maxScore')::numeric>0)=4))),
 recent AS (SELECT ${projection} FROM eligible WHERE submitted_at >= $2::timestamptz - interval '60 days' AND ((score IS NOT NULL AND max_score>0) OR result->>'method'='AI') ORDER BY submitted_at DESC,id ASC LIMIT 20)
 SELECT ${projection} FROM full_ranked WHERE rn<=3 UNION SELECT ${projection} FROM recent
 ${dynamicEnabled() ? `UNION SELECT ${projection} FROM (SELECT DISTINCT ON(component) ${projection} FROM eligible
 WHERE productive_placement
 ORDER BY component,submitted_at DESC,id) productive` : ''}`,
    [userId, asOf],
  );
  return buildAbilityProfile(rows, asOf);
}
