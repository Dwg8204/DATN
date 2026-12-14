import {FullTestSessionsRepository} from '../../full-tests/repositories/full-test-sessions.repository';
import { RedisCacheService } from '../../../common/cache/redis-cache.service';
import { AbilityProfile, buildAbilityProfile } from '../../ai-shared/ability-profile';
import { cachedAbility, dashboardScope } from '../../ai-shared/dashboard-state';
import { Injectable, Optional } from '@nestjs/common';
import { localDay } from '../../personalization/policies/calendar';
import { AuthUser } from '../../auth/types/auth-user.type';
import { StudentDashboardQueryDto } from '../dto/student-dashboard-query.dto';
import { DashboardAttemptRow, TestAttemptsRepository } from '../repositories/test-attempts.repository';

const SKILLS = {
  GRAMMAR_VOCAB: 'grammar', READING: 'reading', LISTENING: 'listening',
  WRITING: 'writing', SPEAKING: 'speaking',
} as const;
function dayNumber(key: string): number {
  return Math.floor(Date.parse(`${key}T00:00:00Z`) / 86_400_000);
}

function roundedAverage(values: number[]): number | null {
  return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
}

function validPercentage(row: DashboardAttemptRow, part: string): number | null {
  if (row.result?.method !== 'OBJECTIVE' && row.result?.method !== 'AI') return null;
  const partNumber = /^part[1-4]$/.test(part) ? Number(part.slice(4)) : null;
  const partResult = partNumber == null ? null : row.result.parts?.find(item => item.partNumber === partNumber);
  if (partNumber != null && !partResult) return null;
  const score = Number(partResult ? partResult.score : row.score);
  const maximum = Number(partResult ? partResult.maxScore : row.maxScore);
  if ((partResult ? partResult.score : row.score) == null || !Number.isFinite(score) || !Number.isFinite(maximum) || maximum <= 0) return null;
  return Math.max(0, Math.min(100, (score / maximum) * 100));
}

function bandStats(rows: DashboardAttemptRow[], profile: AbilityProfile) {
  const bySkill = new Map(profile.bySkill.map(s=>[SKILLS[s.skill],s.band]));
  const scoresBySkill = new Map<string, number[]>();
  for (const row of rows) {
    const skill = SKILLS[row.component];
    const score = validPercentage(row, 'full');
    if (score != null) scoresBySkill.set(skill, [...(scoresBySkill.get(skill) ?? []), score]);
  }
  const avgBand = profile.overall.band;
  const ranked = [...scoresBySkill.entries()].map(([name, values]) => ({
    name, average: values.reduce((sum, value) => sum + value, 0) / values.length,
  })).sort((a, b) => a.average - b.average);
  const skillBand = (entry?: { name: string; average: number }) => entry
    ? { name: entry.name, band: bySkill.get(entry.name as typeof SKILLS[keyof typeof SKILLS]) ?? null } : { name: null, band: null };
  return { avgBand, bestSkill: skillBand(ranked.at(-1)),
    weakSkill: skillBand(ranked.length > 1 ? ranked[0] : undefined) };
}

function streak(rows: DashboardAttemptRow[], now: Date, timezone: string): number {
  const days = [...new Set(rows.map(row => dayNumber(localDay(new Date(row.submittedAt), timezone))))]
    .sort((a, b) => b - a);
  if (!days.length) return 0;
  const today = dayNumber(localDay(now, timezone));
  if (days[0] < today - 1) return 0;
  let count = 1;
  while (count < days.length && days[count] === days[count - 1] - 1) count += 1;
  return count;
}

export function buildStudentDashboard(rows: DashboardAttemptRow[], query: StudentDashboardQueryDto, now = new Date(), timezone = 'Asia/Ho_Chi_Minh', abilityProfile?: AbilityProfile) {
  // Rows are ordered by submission time, oldest first.
  const skillScores: Record<string, number | null> = Object.fromEntries(Object.keys(SKILLS).map(key => [key, null]));
  for (const row of rows) {
    if (row.fullTestId) continue;
    const percentage = validPercentage(row, 'full');
    skillScores[row.component] = percentage === null ? null : percentage / 2;
  }
  const skillCounts: Record<string, number> = { all: rows.length, listening: 0, reading: 0, writing: 0, speaking: 0, grammar: 0 };
  const partCounts: Record<string, number> = { full: 0, part1: 0, part2: 0, part3: 0, part4: 0 };
  for (const row of rows) {
    const skill = SKILLS[row.component];
    skillCounts[skill] += 1;
    if (query.skill !== 'all' && query.skill !== skill) continue;
    partCounts.full += 1;
    for (const part of row.result?.parts ?? []) {
      if (part.partNumber >= 1 && part.partNumber <= 4) partCounts[`part${part.partNumber}`] += 1;
    }
  }

  const realScores = rows.map(row => validPercentage(row, 'full')).filter((value): value is number => value != null);
  const profile = abilityProfile ?? buildAbilityProfile(rows.map(row=>({...row,result:row.result ? {...row.result,parts:row.result.parts.map(p=>({...p,maxScore:p.maxScore??0}))} : null,status:'SUBMITTED',scope:'FULL_SKILL',submitted_at:row.submittedAt,max_score:row.maxScore,estimated_cefr:row.estimatedCefr})),now);
  const { avgBand, bestSkill, weakSkill } = bandStats(rows, profile);
  const earliestDay = query.range === 'all' ? -Infinity : dayNumber(localDay(now, timezone)) - Number(query.range) + 1;
  const dated = rows.filter(row => dayNumber(localDay(new Date(row.submittedAt), timezone)) >= earliestDay);
  const distribution = Object.entries(SKILLS).map(([component, name]) => ({
    name, value: dated.filter(row => row.component === component).length,
  }));
  const chartRows = dated.filter(row => query.skill === 'all' || SKILLS[row.component] === query.skill);
  const grouped = new Map<string, Record<string, number[]>>();
  for (const row of chartRows) {
    const percentage = validPercentage(row, query.part);
    if (percentage == null) continue;
    const key = localDay(new Date(row.submittedAt), timezone);
    const values = grouped.get(key) ?? {};
    const skill = SKILLS[row.component];
    (values[skill] ??= []).push(percentage);
    grouped.set(key, values);
  }
  const scoreOverTime = [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([key, values]) => ({ date: `${key.slice(8, 10)}/${key.slice(5, 7)}`, day: key,
      ...Object.fromEntries(Object.entries(values).map(([skill, scores]) => [skill, roundedAverage(scores)])) }));

  return {
    skillScores, abilityProfile: profile, totalTests: rows.length, averageScore: roundedAverage(realScores), averageBand: avgBand,
    streak: streak(rows, now, timezone), bestSkill, weakSkill,
    skillCounts, partCounts, scoreOverTime, skillDistribution: distribution,
    excludedSimulatedScores: rows.filter(row => row.result?.method === 'SIMULATED').length,
  };
}

@Injectable()
export class StudentDashboardService {
  constructor(private readonly repository: TestAttemptsRepository,
    @Optional() private readonly cache?: RedisCacheService) {}

  async get(actor: AuthUser, query: StudentDashboardQueryDto) {
    const state = await this.repository.dashboardCacheState(actor.id);
    const now = new Date();
    const timezone = state.timezone ?? 'UTC';
    const scope = dashboardScope(actor.id, state, now);
    const load = async () => {
      const db = this.repository.dataSource;
      const [profile, sessions, attempts, [latest]] = await Promise.all([
        cachedAbility(db, this.cache, actor.id, scope, now),
        FullTestSessionsRepository.dashboardSessions(db.manager, actor.id, timezone,
          !query.range || query.range === 'all' ? null : Number(query.range), now),
        this.repository.dashboardAttempts(actor.id),
        db.manager.query<{components: {component: string; scaleScore: number | null}[] | null}[]>(
          `SELECT result->'components' AS components FROM test_attempts
           WHERE student_id=$1 AND component='FULL_TEST' AND purpose='EXAM' AND status='SUBMITTED'
           ORDER BY submitted_at DESC NULLS LAST, id DESC LIMIT 1`, [actor.id]),
      ]);
      const levels=['A1','A2','B1','B2','C'];
      const trend=sessions.filter(s=>s.status==='SUBMITTED' && s.cefr && levels.includes(s.cefr))
        .map(s=>({date:s.date,fullTest:levels.indexOf(s.cefr!)+1}));
      const summary = buildStudentDashboard(attempts, query, now, timezone, profile);
      if (latest) {
        for (const key of Object.keys(SKILLS)) {
          summary.skillScores[key] = latest.components?.find(row => row.component === key)?.scaleScore ?? null;
        }
      }
      return {...summary,fullTests:{started:sessions.length,completed:sessions.filter(s=>s.status==='SUBMITTED').length,latest:trend.length?levels[trend[trend.length-1].fullTest-1]:null,trend}};
    };
    // A post-submit/grade revision gets a new key even before TTL expiry. Old in-flight
    // reads cannot populate the new revision. Day/timezone also affect streak and charts.
    const key = JSON.stringify([scope,
      query.skill ?? 'all', query.part ?? 'all', query.range ?? 'all']);
    return this.cache ? this.cache.revalidate('student-dashboard:v3', key, 60, 600, load) : load();
  }
}
