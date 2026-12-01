/** Projection shared by exam and practice history. Child scores stay hidden during an exam. */
export function fullTestHistory() {
  return `CASE WHEN a.component='FULL_TEST' THEN (SELECT jsonb_agg(jsonb_build_object('component',c.component,'status',c.status,
                'score',CASE WHEN a.purpose='PRACTICE' OR a.status IN ('SUBMITTED','ABANDONED') THEN c.score END,
                'cefr',CASE WHEN a.purpose='PRACTICE' OR a.status IN ('SUBMITTED','ABANDONED') THEN c.estimated_cefr END) ORDER BY c.started_at,c.id)
                FROM test_attempts c WHERE c.full_test_attempt_id=a.id) END AS children`;
}
