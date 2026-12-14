import { DataSource } from 'typeorm';
import { RedisCacheService } from '../../common/cache/redis-cache.service';
import { dynamicEnabled } from '../../config/personalization-dynamic';
import { localDay } from '../personalization/policies/calendar';
import { readAbilityProfile } from './ability-profile.repository';

// Read the committed token directly, including after a Redis outage. At most
// one row per source, regardless of the number of attempts or plan items.
export async function dashboardState(db: DataSource, id: string) {
  const [row] = await db.query<{ timezone: string; revision: string; goalTimezone: string | null }[]>(
    `SELECT u.timezone, (SELECT timezone FROM learning_goals WHERE user_id=u.id AND status='ACTIVE' LIMIT 1) AS "goalTimezone",
      COALESCE((SELECT string_agg(revision::text, ',' ORDER BY source,owner_id)
      FROM dashboard_versions WHERE owner_id IN (u.id,'00000000-0000-0000-0000-000000000000')), '') revision
      FROM users u WHERE id=$1`, [id]);
  if (!row) throw new Error('Missing dashboard user');
  return row;
}

export function dashboardScope(id: string, state: { timezone: string; revision: string; goalTimezone?: string | null }, now: Date) {
  const zone = state.timezone ?? 'UTC';
  return JSON.stringify([id,state.revision,zone,localDay(now,zone),state.goalTimezone,
    state.goalTimezone && localDay(now,state.goalTimezone),dynamicEnabled()]);
}

export function cachedAbility(db: DataSource, cache: RedisCacheService | undefined,
  id: string, scope: string, now: Date, refresh = false) {
  const load = () => readAbilityProfile(db.manager, id, now);
  return cache ? cache.shared('dashboard-ability:v1', scope, 300, load, refresh) : load();
}
