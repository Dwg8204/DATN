import { CORE_REFERENCE_TTL_SECONDS } from './full-test.constants';
import { DataSource, EntityManager } from 'typeorm';
import { RedisCacheService } from '../../common/cache/redis-cache.service';
import { CoreReference } from './full-test.policy';

export function readCoreReference(
  db: DataSource | EntityManager,
  cache: RedisCacheService,
  refresh = false,
): Promise<CoreReference> {
  return cache.getOrLoad(
    'full-test:core-reference:v1',
    'latest',
    CORE_REFERENCE_TTL_SECONDS,
    async () => {
      const [row] = await db.query(`WITH latest AS (
      SELECT DISTINCT ON (a.student_id) a.score * 50 / a.max_score AS scaled
      FROM test_attempts a JOIN users u ON u.id=a.student_id JOIN roles r ON r.id=u.role_id
      WHERE a.component='GRAMMAR_VOCAB' AND a.scope='FULL_SKILL' AND a.purpose='EXAM'
        AND a.status='SUBMITTED' AND a.result->>'method'='OBJECTIVE' AND r.code<>'ADMIN'
        AND a.max_score>0 AND a.score BETWEEN 0 AND a.max_score
      ORDER BY a.student_id,a.submitted_at DESC NULLS LAST,a.id DESC)
      SELECT avg(scaled)::float8 mean,stddev_pop(scaled)::float8 sd,count(*)::int n,now() AS computed FROM latest`);
      return {
        mean: row.mean,
        sd: row.sd,
        n: row.n,
        computedAt: new Date(row.computed).toISOString(),
        source: 'APTIMATE' as const,
      };
    },
    refresh,
  );
}
