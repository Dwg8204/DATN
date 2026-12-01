/** SQL alias is supplied only by repository code. */
export function childResultVisible(alias = 'test_attempts') {
  return `(${alias}.full_test_attempt_id IS NULL OR EXISTS (
    SELECT 1 FROM test_attempts visible_parent WHERE visible_parent.id=${alias}.full_test_attempt_id
    AND (visible_parent.purpose='PRACTICE' OR visible_parent.status IN ('SUBMITTED','ABANDONED'))))`;
}
