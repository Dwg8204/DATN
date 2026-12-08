import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  ScaleReviewRow, DashboardBucket, DashboardBucketRow, DashboardComponentBucketRow, DashboardRange,
} from '../types/admin-dashboard.type';

type DashboardTotals = {
  active_current: string;
  active_previous: string;
  users_current: string;
  users_previous: string;
};

@Injectable()
export class AdminDashboardRepository {
  constructor(private readonly dataSource: DataSource) {}

  async totals(range: DashboardRange): Promise<DashboardTotals> {
    const rows = await this.dataSource.query<DashboardTotals[]>(
      `SELECT
         (SELECT count(DISTINCT student_id) FROM test_attempts
          WHERE component<>'FULL_TEST' AND purpose='EXAM' AND started_at >= $1 AND started_at < $2)::text AS active_current,
         (SELECT count(DISTINCT student_id) FROM test_attempts
          WHERE component<>'FULL_TEST' AND purpose='EXAM' AND started_at >= $3 AND started_at < $4)::text AS active_previous,
         (SELECT count(*) FROM users u JOIN roles r ON r.id=u.role_id
          WHERE r.code <> 'ADMIN' AND u.created_at >= $1 AND u.created_at < $2)::text AS users_current,
         (SELECT count(*) FROM users u JOIN roles r ON r.id=u.role_id
          WHERE r.code <> 'ADMIN' AND u.created_at >= $3 AND u.created_at < $4)::text AS users_previous`,
      [range.start, range.end, range.comparisonStart, range.comparisonEnd],
    );
    return rows[0];
  }

  registerReviews(range: DashboardRange) {
    return this.dataSource.query<import('../types/admin-dashboard.type').AdminDashboardResponse['registerReviews']>(
      `SELECT a.id, r->'registerObservations' AS emails FROM test_attempts a
       CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(a.result #> '{writing,taskRatings}')='array' THEN a.result #> '{writing,taskRatings}' ELSE '[]'::jsonb END) r
       WHERE a.component='WRITING' AND a.completed_at >= $1 AND a.completed_at < $2
         AND r->>'partNumber'='4' AND jsonb_typeof(r->'registerObservations')='array'
       ORDER BY a.completed_at DESC, a.id LIMIT 20`, [range.start, range.end]);
  }

  scaleReviews(range: DashboardRange): Promise<ScaleReviewRow[]> {
    return this.dataSource.query<ScaleReviewRow[]>(
      `SELECT id, component, estimated_cefr AS estimate,
        result -> lower(component::text) ->> 'aiCefrOpinion' AS opinion
       FROM test_attempts WHERE component IN ('WRITING','SPEAKING') AND scope='FULL_SKILL'
         AND completed_at >= $1 AND completed_at < $2
         AND result -> lower(component::text) -> 'qualityFlags' ? 'SCALE_CEFR_MISMATCH'
       ORDER BY completed_at DESC, id LIMIT 20`, [range.start, range.end]);
  }

  activeLearnerTrend(range: DashboardRange): Promise<DashboardBucketRow[]> {
    return this.dataSource.query<DashboardBucketRow[]>(
      `SELECT ${this.bucketExpression('started_at', range.bucket)} AS bucket,
              count(DISTINCT student_id)::text AS value
       FROM test_attempts
       WHERE component<>'FULL_TEST' AND purpose='EXAM' AND started_at >= $1 AND started_at < $2
       GROUP BY bucket ORDER BY bucket`,
      [range.start, range.end],
    );
  }

  newUserTrend(range: DashboardRange): Promise<DashboardBucketRow[]> {
    return this.dataSource.query<DashboardBucketRow[]>(
      `SELECT ${this.bucketExpression('u.created_at', range.bucket)} AS bucket, count(*)::text AS value
       FROM users u JOIN roles r ON r.id=u.role_id
       WHERE r.code <> 'ADMIN' AND u.created_at >= $1 AND u.created_at < $2
       GROUP BY bucket ORDER BY bucket`,
      [range.start, range.end],
    );
  }

  async fullTests(range:DashboardRange) {
    const [summary]=await this.dataSource.query(`WITH sessions AS (
      SELECT status,estimated_cefr,grading_status FROM test_attempts WHERE component='FULL_TEST' AND purpose='EXAM' AND started_at>=$1 AND started_at<$2)
      SELECT count(*)::int started,count(*) FILTER(WHERE status='SUBMITTED')::int completed,
        (SELECT count(*)::int FROM test_attempts a LEFT JOIN attempt_progress p ON p.attempt_id=a.id
        WHERE a.component='FULL_TEST' AND a.purpose='EXAM' AND a.status='ABANDONED'
        AND coalesce((p.progress->>'endedAt')::timestamptz,a.updated_at)>=$1
        AND coalesce((p.progress->>'endedAt')::timestamptz,a.updated_at)<$2) abandoned,count(*) FILTER(WHERE status='SUBMITTED' AND grading_status IN ('QUEUED','PROCESSING'))::int waiting,
        (SELECT count(*)::int FROM tests WHERE component='FULL_TEST' AND purpose='EXAM' AND status='PUBLISHED') published,
        (SELECT jsonb_object_agg(estimated_cefr,n) FROM (SELECT estimated_cefr,count(*) n FROM sessions WHERE status='SUBMITTED' AND estimated_cefr IS NOT NULL GROUP BY estimated_cefr) bands) distribution FROM sessions`,[range.start,range.end]);
    return summary;
  }

  testsCreated(range: DashboardRange): Promise<DashboardComponentBucketRow[]> {
    return this.dataSource.query<DashboardComponentBucketRow[]>(
      `SELECT ${this.bucketExpression('created_at', range.bucket)} AS bucket,
              component, count(*)::text AS value
       FROM tests WHERE purpose='EXAM' AND created_at >= $1 AND created_at < $2
       GROUP BY bucket, component ORDER BY bucket, component`,
      [range.start, range.end],
    );
  }

  testActivity(range: DashboardRange): Promise<DashboardComponentBucketRow[]> {
    return this.dataSource.query<DashboardComponentBucketRow[]>(
      `SELECT ${this.bucketExpression('started_at', range.bucket)} AS bucket,
              component, count(*)::text AS value
       FROM test_attempts WHERE purpose='EXAM' AND started_at >= $1 AND started_at < $2
       GROUP BY bucket, component ORDER BY bucket, component`,
      [range.start, range.end],
    );
  }

  private bucketExpression(column: string, bucket: DashboardBucket): string {
    return `date_trunc('${bucket}', ${column} AT TIME ZONE 'Asia/Bangkok') AT TIME ZONE 'Asia/Bangkok'`;
  }
}
