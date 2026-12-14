import { DataSource } from 'typeorm';
import { RedisCacheService } from '../../common/cache/redis-cache.service';
import { dynamicEnabled } from '../../config/personalization-dynamic';
import { localDay } from '../personalization/policies/calendar';
import { readAbilityProfile } from './ability-profile.repository';

// xmin changes with the transaction that writes a row. Combine it with the
// primary key so inserts, edits and deletes change the cache key without
// reading answer JSON, sorting attempts or writing any version records.
const activity = `
  (SELECT bit_xor(hashtextextended(a.id::text, a.xmin::text::bigint))
     FROM test_attempts a WHERE a.student_id=u.id),
  (SELECT bit_xor(hashtextextended(t.id::text, t.xmin::text::bigint))
     FROM tests t WHERE t.is_placement OR t.placement_family_id IS NOT NULL)`;

const learning = `
  (SELECT bit_xor(hashtextextended(g.id::text, g.xmin::text::bigint)) FROM learning_goals g WHERE g.user_id=u.id),
  (SELECT bit_xor(hashtextextended(p.id::text, p.xmin::text::bigint)) FROM study_plans p WHERE p.user_id=u.id),
  (SELECT bit_xor(hashtextextended(i.id::text, i.xmin::text::bigint)) FROM study_plan_items i
     JOIN study_plans p ON p.id=i.plan_id WHERE p.user_id=u.id),
  (SELECT bit_xor(hashtextextended(t.id::text, t.xmin::text::bigint)) FROM tests t
     WHERE t.id IN (SELECT i.test_id FROM study_plan_items i JOIN study_plans p ON p.id=i.plan_id WHERE p.user_id=u.id)),
  (SELECT bit_xor(hashtextextended(l.id::text, l.xmin::text::bigint)) FROM learning_insights l WHERE l.user_id=u.id),
  (SELECT bit_xor(hashtextextended(n.id::text, n.xmin::text::bigint)) FROM user_notebook_items n WHERE n.user_id=u.id),
  (SELECT bit_xor(hashtextextended(e.id::text, e.xmin::text::bigint)) FROM vocabulary_review_events e
     JOIN user_notebook_items n ON n.id=e.notebook_item_id WHERE n.user_id=u.id),
  (SELECT bit_xor(hashtextextended(s.topic_id::text, s.xmin::text::bigint)) FROM learner_topic_states s WHERE s.user_id=u.id),
  (SELECT f.xmin::text FROM learner_preferences f WHERE f.user_id=u.id),
  (SELECT bit_xor(hashtextextended(d.id::text, d.xmin::text::bigint)) FROM dictation_attempts d WHERE d.user_id=u.id)`;

export async function dashboardState(db: DataSource, id: string, overview = true) {
  const [row] = await db.query<{ timezone: string; revision: string; learningRevision?: string; goalTimezone?: string | null }[]>(
    `SELECT u.timezone, json_build_array(${activity})::text AS revision
      ${overview ? `, (SELECT timezone FROM learning_goals WHERE user_id=u.id AND status='ACTIVE' LIMIT 1) AS "goalTimezone",
        json_build_array(${learning})::text AS "learningRevision"` : ''}
      FROM users u WHERE id=$1`, [id]);
  if (!row) throw new Error('Missing dashboard user');
  return row;
}

export function dashboardScope(id: string, state: { timezone: string; revision: string }, now: Date) {
  const zone = state.timezone ?? 'UTC';
  return JSON.stringify(['rows-v1', id, state.revision, zone, localDay(now, zone), dynamicEnabled()]);
}

export function overviewScope(scope: string, state: { goalTimezone?: string | null; learningRevision?: string }, now: Date) {
  return JSON.stringify([scope, state.learningRevision, state.goalTimezone,
    state.goalTimezone && localDay(now, state.goalTimezone),
    process.env.PERSONALIZATION_AI_ENABLED, process.env.PERSONALIZATION_RAG_ENABLED]);
}

export function cachedAbility(db: DataSource, cache: RedisCacheService | undefined,
  id: string, scope: string, now: Date, refresh = false) {
  const load = () => readAbilityProfile(db.manager, id, now);
  return cache ? cache.shared('dashboard-ability:v1', scope, 300, load, refresh) : load();
}
